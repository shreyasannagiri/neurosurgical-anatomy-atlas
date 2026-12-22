// Build dist/index.html (+ credits.html) for the real-anatomy atlas.
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const parts = { KBOLD: rd('src/kb_old.js'), KB: rd('src/kb.js'), MESHER: rd('src/mesher.js'), WORKER: rd('src/worker.js'), APP: rd('src/app.js') };
for (const [k, v] of Object.entries(parts)) if (/<\/script/i.test(v)) throw new Error(k + ' contains </script');
const files = ['atlas.json', 'lab.png', 't1.png', 't2.png', 'bp3d.json', 'bp3d.png', 'plan.json', 'tis.png'];
const total = files.reduce((s, f) => s + fs.statSync(path.join(R, 'dist/data', f)).size, 0);
let html = rd('src/template.html');
for (const [k, v] of Object.entries(parts)) html = html.replace(`/*${k}*/`, () => v);
html = html.replace('<script id="src-kbold">', () => `<script>window.__MANIFEST=${JSON.stringify({ total, t2: fs.statSync(path.join(R, 'dist/data/t2.png')).size })};</script>\n<script id="src-kbold">`);
fs.writeFileSync(path.join(R, 'dist/index.html'), html);
const partB = fs.readFileSync(process.argv[2] || path.join(R, 'licenses/SLICER_LICENSE_PART_B.txt'), 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
fs.writeFileSync(path.join(R, 'dist/credits.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Credits and licences</title>
<style>body{margin:0 auto;max-width:760px;padding:24px 18px 60px;font:16px/1.6 system-ui,sans-serif;color:#141922;background:#fff}h1{font-size:30px;line-height:1.1}pre{white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace;background:#f4f6f9;padding:14px;border-radius:8px}</style></head><body>
<h1>Credits and licences</h1>
<h2>SPL/PNL Brain Atlas (MRI, label maps)</h2>
<p>Halle M, Talos IF, Jakab M, Makris N, Meier D, Wald L, Fischl B, Kikinis R. Multi-modality MRI-based Atlas of the Brain. Surgical Planning Laboratory and Psychiatry Neuroimaging Laboratory, Brigham and Women's Hospital, 2017. Source: <a href="https://www.openanatomy.org/atlas-pages/atlas-spl-nac-brain.html">openanatomy.org</a>.</p>
<p><b>Modifications in this app:</b> the 1 mm T1 and T2 volumes and the label map were cropped to the head, intensity-normalised to 8 bits and re-encoded as PNG byte streams; a head mask was derived from the T1; 3D surfaces are generated from the labels in the browser; label names were reformatted. These are modified versions and are not the original atlas.</p>
<p>This product is not endorsed by Brigham and Women's Hospital, the contributors or their funders. It is for education only; clinical applications are neither recommended nor advised.</p>
<pre>All or portions of this licensed product (such portions are the "Software") have been obtained under license from The Brigham and Women's Hospital, Inc. and are subject to the following terms and conditions:

${esc(partB)}</pre>
<h2>BodyParts3D (skull, smaller arteries, orbital nerves, eye parts)</h2>
<p>BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International (<a href="https://creativecommons.org/licenses/by/4.0/">licence</a>; <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/">source</a>). Mitsuhashi N, et al. BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids Res. 2009;37:D782–5.</p>
<p><b>Modifications:</b> selected head structures were simplified and fitted to the atlas head with an affine transform (median surface error about 2 mm); skull bones were nudged outward where they overlapped the brain. Smaller arterial branches were then moved to follow arteries traced on the atlas MRI and lifted out of the brain; the main arteries, dural sinuses, falx, tentorium and cranial nerves III–XII were made for this atlas and are not from BodyParts3D. Teeth were merged into upper and lower sets.</p>
<h2>Anatomical reference</h2>
<p>Rhoton AL Jr. Cranial Anatomy and Surgical Approaches. Neurosurgery / Lippincott Williams &amp; Wilkins, 2003. Used as a reference for relationships and measurements, which are paraphrased and cited by chapter and page. No text or figures are reproduced; no endorsement is implied.</p>
</body></html>`);
console.log('built', (html.length / 1024).toFixed(0) + ' KB', 'data', (total / 1e6).toFixed(1) + ' MB');
