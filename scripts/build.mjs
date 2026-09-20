import { build } from 'esbuild';
import { mkdir,copyFile } from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await build({entryPoints:['plugin/main.ts'],bundle:true,external:['obsidian'],format:'cjs',platform:'browser',target:'es2020',outfile:'dist/main.js',logLevel:'info'});
for(const name of ['manifest.json','versions.json'])await copyFile(name,'dist/'+name);
await copyFile('plugin/styles.css','dist/styles.css');
