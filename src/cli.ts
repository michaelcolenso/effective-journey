// ── sketch CLI ──────────────────────────────────────────────────────────────
// Command-line interface for the sketch API prototyping tool.

import { Command } from 'commander';
import { readFileSync, writeFileSync, watchFile, unwatchFile } from 'fs';
import { parse } from './parser';
import { generateTypes } from './generators/typescript';
import { generateOpenAPI } from './generators/openapi';
import { generateSeedData } from './generators/data';
import { startServer } from './server';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
};

const program = new Command();

program
  .name('sketch')
  .description('Rapid API prototyping from a concise DSL')
  .version('0.1.0');

// ── serve ───────────────────────────────────────────────────────────────────

program
  .command('serve')
  .description('Start a mock API server from a .sketch file')
  .argument('<file>', 'Path to the .sketch file')
  .option('-p, --port <port>', 'Port number', '3000')
  .option('-s, --seed <seed>', 'Random seed for deterministic data', '42')
  .option('-n, --count <count>', 'Number of seed records per model', '10')
  .option('-l, --latency <ms>', 'Add simulated latency to responses (milliseconds)', '0')
  .option('--validate', 'Enable request body validation against model schemas', false)
  .option('-w, --watch', 'Watch the .sketch file for changes and restart', false)
  .action((file: string, opts: {
    port: string;
    seed: string;
    count: string;
    latency: string;
    validate: boolean;
    watch: boolean;
  }) => {
    const port = parseInt(opts.port, 10);
    const seed = parseInt(opts.seed, 10);
    const count = parseInt(opts.count, 10);
    const latency = parseInt(opts.latency, 10);

    if (opts.watch) {
      startWithWatch(file, port, seed, count, { latency, validate: opts.validate });
    } else {
      const sketch = loadAndParse(file);
      startServer(sketch, port, seed, count, { latency, validate: opts.validate });
    }
  });

// ── types ───────────────────────────────────────────────────────────────────

program
  .command('types')
  .description('Generate TypeScript interfaces from a .sketch file')
  .argument('<file>', 'Path to the .sketch file')
  .option('-o, --output <file>', 'Output file (stdout if omitted)')
  .action((file: string, opts: { output?: string }) => {
    const sketch = loadAndParse(file);
    const output = generateTypes(sketch);

    if (opts.output) {
      writeFileSync(opts.output, output, 'utf-8');
      console.log(`${ANSI.green}✓${ANSI.reset} TypeScript interfaces written to ${ANSI.bold}${opts.output}${ANSI.reset}`);
    } else {
      process.stdout.write(output);
    }
  });

// ── openapi ─────────────────────────────────────────────────────────────────

program
  .command('openapi')
  .description('Generate OpenAPI 3.0 spec from a .sketch file')
  .argument('<file>', 'Path to the .sketch file')
  .option('-o, --output <file>', 'Output file (stdout if omitted)')
  .option('-t, --title <title>', 'API title', 'Sketch API')
  .action((file: string, opts: { output?: string; title: string }) => {
    const sketch = loadAndParse(file);
    const spec = generateOpenAPI(sketch, opts.title);
    const json = JSON.stringify(spec, null, 2);

    if (opts.output) {
      writeFileSync(opts.output, json, 'utf-8');
      console.log(`${ANSI.green}✓${ANSI.reset} OpenAPI spec written to ${ANSI.bold}${opts.output}${ANSI.reset}`);
    } else {
      process.stdout.write(json + '\n');
    }
  });

// ── seed ────────────────────────────────────────────────────────────────────

program
  .command('seed')
  .description('Generate mock seed data as JSON')
  .argument('<file>', 'Path to the .sketch file')
  .option('-o, --output <file>', 'Output file (stdout if omitted)')
  .option('-n, --count <count>', 'Number of records per model', '10')
  .option('-s, --seed <seed>', 'Random seed', '42')
  .action((file: string, opts: { output?: string; count: string; seed: string }) => {
    const sketch = loadAndParse(file);
    const data = generateSeedData(
      sketch.models,
      parseInt(opts.count, 10),
      parseInt(opts.seed, 10),
    );
    const json = JSON.stringify(data, null, 2);

    if (opts.output) {
      writeFileSync(opts.output, json, 'utf-8');
      console.log(`${ANSI.green}✓${ANSI.reset} Seed data written to ${ANSI.bold}${opts.output}${ANSI.reset}`);
    } else {
      process.stdout.write(json + '\n');
    }
  });

// ── validate ────────────────────────────────────────────────────────────────

program
  .command('validate')
  .description('Validate a .sketch file without generating anything')
  .argument('<file>', 'Path to the .sketch file')
  .action((file: string) => {
    const sketch = loadAndParse(file);
    console.log(`${ANSI.green}✓${ANSI.reset} Valid sketch file`);
    console.log(`  ${ANSI.dim}Models:${ANSI.reset}    ${sketch.models.map(m => m.name).join(', ')}`);
    console.log(`  ${ANSI.dim}Endpoints:${ANSI.reset} ${sketch.endpoints.length}`);
  });

// ── Helpers ─────────────────────────────────────────────────────────────────

function loadAndParse(filePath: string) {
  let content: string;
  try {
    content = readFileSync(filePath, 'utf-8');
  } catch {
    console.error(`${ANSI.red}Error:${ANSI.reset} Cannot read file: ${filePath}`);
    process.exit(1);
  }

  try {
    return parse(content);
  } catch (err) {
    console.error(`${ANSI.red}Parse error:${ANSI.reset} ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
}

// ── Watch mode ──────────────────────────────────────────────────────────────

function startWithWatch(
  filePath: string,
  port: number,
  seed: number,
  count: number,
  options: { latency: number; validate: boolean },
): void {
  let server: ReturnType<typeof import('net').createServer> | null = null;

  function boot() {
    // Close existing server
    if (server) {
      server.close();
      server = null;
    }

    let sketch;
    try {
      const content = readFileSync(filePath, 'utf-8');
      sketch = parse(content);
    } catch (err) {
      console.error(`\n${ANSI.red}Parse error:${ANSI.reset} ${err instanceof Error ? err.message : err}`);
      console.error(`${ANSI.dim}Watching for changes...${ANSI.reset}\n`);
      return;
    }

    const { createApp } = require('./server') as typeof import('./server');
    const app = createApp(sketch, seed, count, options);

    server = app.listen(port, () => {
      console.log('');
      console.log(`${ANSI.bold}  sketch${ANSI.reset} ${ANSI.dim}v0.1.0${ANSI.reset}`);
      console.log('');
      console.log(`  ${ANSI.green}▶${ANSI.reset} Server running at ${ANSI.cyan}${ANSI.bold}http://localhost:${port}${ANSI.reset}`);
      const flags: string[] = [`Seed: ${seed}`, `Records per model: ${count}`];
      if (options.latency > 0) flags.push(`Latency: ${options.latency}ms`);
      if (options.validate) flags.push('Validation: on');
      flags.push('Watch: on');
      console.log(`  ${ANSI.dim}  ${flags.join(' | ')}${ANSI.reset}`);
      console.log('');
      console.log(`  ${ANSI.bold}Models${ANSI.reset}`);
      for (const model of sketch.models) {
        console.log(`  ${ANSI.dim}•${ANSI.reset} ${model.name} ${ANSI.dim}(${model.fields.length} fields)${ANSI.reset}`);
      }
      console.log('');
      console.log(`  ${ANSI.bold}Endpoints${ANSI.reset}`);
      for (const ep of sketch.endpoints) {
        console.log(`  ${ep.method.padEnd(7)} ${ep.path}`);
      }
      console.log('');
      console.log(`  ${ANSI.dim}Watching ${filePath} for changes...${ANSI.reset}`);
      console.log(`  ${ANSI.dim}Press Ctrl+C to stop${ANSI.reset}`);
      console.log('');
    });
  }

  // Initial boot
  boot();

  // Watch for file changes
  watchFile(filePath, { interval: 500 }, () => {
    console.log(`\n${ANSI.yellow}↻${ANSI.reset} ${ANSI.bold}File changed${ANSI.reset} — restarting server...\n`);
    boot();
  });

  // Cleanup on exit
  process.on('SIGINT', () => {
    unwatchFile(filePath);
    if (server) server.close();
    process.exit(0);
  });
}

// ── Run ─────────────────────────────────────────────────────────────────────

program.parse();
