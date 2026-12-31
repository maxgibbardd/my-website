#!/usr/bin/env node
/*
 * hash-password.mjs: turns a password into the value for PRIVATE_PASSWORD_HASH.
 *
 *   npm run hash-password            asks for it, without echoing
 *   npm run hash-password -- 'pw'    takes it from the command line (lands in shell history)
 */

import readline from 'node:readline';
import { hashPassword } from '../api/_lib/auth.js';

function ask(question) {
  return new Promise(function (resolve) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = rl._writeToOutput.bind(rl);
    let muted = false;
    rl._writeToOutput = (s) => (muted ? undefined : write(s));
    rl.question(question, function (answer) {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

let password = process.argv[2];
if (!password) {
  if (!process.stdin.isTTY) {
    console.error('Run this in a terminal, or pass the password as an argument.');
    process.exit(1);
  }
  password = await ask('Password: ');
  const again = await ask('Again:    ');
  if (password !== again) {
    console.error('Those did not match.');
    process.exit(1);
  }
}
if (password.length < 12) {
  console.error('Use at least 12 characters. This password is the only thing in front of your data.');
  process.exit(1);
}
console.log('\nPRIVATE_PASSWORD_HASH=' + hashPassword(password) + '\n');
