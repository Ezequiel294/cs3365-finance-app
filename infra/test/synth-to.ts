import { App } from 'aws-cdk-lib';
import { buildApp } from '../lib/app';

// Synthesizes the app into the directory given as the first argument. The synth test runs
// this in a child process: NodejsFunction bundling cannot write to a test worker's stdio.
const outdir = process.argv[2];
if (!outdir) throw new Error('usage: synth-to.ts <outdir>');
buildApp(new App({ outdir })).synth();
