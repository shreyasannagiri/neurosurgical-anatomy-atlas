# Neurosurgical anatomy atlas

An interactive 3D head-and-brain atlas for learning neurosurgical anatomy. It is built on the real 3T MRI and expert label map of one healthy volunteer, with the skull, arteries and cranial nerves fitted to the same head. Every structure you click is linked to axial, coronal and sagittal MRI views.

**Live site: https://shreyasannagiri.github.io/neurosurgical-anatomy-atlas/**

**For education only. Not for clinical use.**

## What's in it

- **Anatomy:** 300+ labelled structures (cortex by gyrus, deep nuclei, ventricles, brainstem, cerebellar lobules), plus 105 arteries, 31 nerves and 27 bones from BodyParts3D. Peel layers, fade, isolate, and cut with an MRI slice.
- **Linked MRI:** T1 and T2 with a label overlay. Click on the MRI to select a structure, including the skull bones.
- **Approaches:** 12 approaches (Kocher and Frazier EVD, transcallosal, pterional, retrosigmoid, telovelar, endonasal, STN/GPi/Vim DBS, amygdalohippocampectomy, supracerebellar infratentorial). Each is planned on this head from its textbook definition, using landmarks measured on the head itself (nasion, bregma, coronal suture, pterion, asterion, inion, opisthion, AC–PC). Each approach has pass/fail checks against textbook criteria and a list of every structure the trajectory crosses.
- **Quiz:** name-it and find-it modes.

## Run it

`dist/` is the built site; open it through any static server:

```bash
python3 -m http.server 8765 --directory dist
```

Then visit http://localhost:8765. It needs a browser with WebGL2 and DecompressionStream support.

Pushing changes to `dist/` on `main` redeploys the live site automatically (`.github/workflows/pages.yml`).

## Rebuild from source

The front end lives in `src/`. Inline it into `dist/index.html` (and regenerate `dist/credits.html`) with:

```bash
node tools/build.js
```

To regenerate the data in `dist/data/` from the original sources (needs Python 3 with numpy, scipy and Pillow):

1. Download and unzip:
   - SPL/PNL brain atlas: https://www.openanatomy.org/atlases/nac/brain-2017-01.zip → `data/spl/brain-2017-01/`
   - BodyParts3D 4.0 (is-a tree, OBJ): https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip → `data/bp3d/isa_BP3D_4.0_obj_99/`
2. Run, in order:
   ```bash
   python3 -I tools/prep_spl.py
   python3 -I tools/register_bp3d.py
   python3 -I tools/prep_bp3d.py
   python3 -I tools/plan_approaches.py
   node tools/build.js
   ```

`data/bp3d_index.json` (the structure index built from the BodyParts3D parts list) and `data/bp3d_affine.json` (the fitted transform) are committed, so step 2 can be re-run without the parts list. `tools/plan_approaches.py` also writes `data/approach_report.txt`, a plain-text log of every landmark, trajectory and check.

## Notes on accuracy

- The skull, arteries and nerves come from a different body (BodyParts3D), fitted by affine registration and ICP; expect 2–3 mm misfit. Bone names on the MRI come from that fitted skull.
- The atlas STN label sits about 6 mm medial to the usual target, so the STN plan uses standard indirect coordinates from the mid-commissural point instead.
- **Kocher's point:** placed 1 cm in front of the coronal suture in the mid-pupillary line (11.4 mm and 31 mm off midline here). The planned line runs to the foramen of Monro: ventricle at 55 mm, foramen at 72 mm, 6° off the skull normal. The classic freehand aim (medial canthus plus ear canal) misses this volunteer's normal-sized ventricles by about 10 mm laterally. You can toggle it on to see this; it works when the ventricles are dilated.

## Sources and licences

- **SPL/PNL Multi-modality MRI-based Atlas of the Brain:** Halle M, Talos IF, Jakab M, Makris N, Meier D, Wald L, Fischl B, Kikinis R. Surgical Planning Laboratory and Psychiatry Neuroimaging Laboratory, Brigham and Women's Hospital. Used under the 3D Slicer Contribution and Software License Agreement, Part B; the full text is in `licenses/SLICER_LICENSE_PART_B.txt`, and the modifications are listed in `dist/credits.html`. This product is not endorsed by Brigham and Women's Hospital, the contributors or their funders.
- **BodyParts3D**, © The Database Center for Life Science, licensed under CC BY 4.0. Selected structures were simplified and fitted to the atlas head.
- Radiopaedia is linked for further reading only; none of its images are included.
