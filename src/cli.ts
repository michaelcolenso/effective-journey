// ── sketch CLI ──────────────────────────────────────────────────────────────
// Command-line interface for the sketch API prototyping tool.

import { Command } from 'commander';
import { readFileSync, writeFileSync } from 'fs';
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
  .action((file: string, opts: { port: string; seed: string; count: string }) => {
    const sketch = loadAndParse(file);
    startServer(
      sketch,
      parseInt(opts.port, 10),
      parseInt(opts.seed, 10),
      parseInt(opts.count, 10),
    );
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

// ── Run ─────────────────────────────────────────────────────────────────────

program.parse();
