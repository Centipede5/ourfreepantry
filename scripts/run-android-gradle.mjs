import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const bundledJdk = path.join(root, '.jdk');
const gradle = path.join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
const args = ['-p', 'android', ...process.argv.slice(2)];
const env = { ...process.env };

if (fs.existsSync(bundledJdk)) {
  env.JAVA_HOME = bundledJdk;
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  env[pathKey] = `${path.join(bundledJdk, 'bin')}${path.delimiter}${env[pathKey] ?? ''}`;
  env.PATH = env[pathKey];
}

const child = spawn(gradle, args, {
  cwd: root,
  env,
  shell: process.platform === 'win32',
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
