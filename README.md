# Neurosurgical anatomy atlas

An interactive 3D head-and-brain atlas for learning neurosurgical anatomy. It is built on the real 3T MRI and expert label map of one healthy volunteer, with the main arteries, dural sinuses and cranial nerves traced or modelled on the same MRI and a skull fitted around it. Every structure you click is linked to axial, coronal and sagittal MRI views.

**Live site: https://shreyasannagiri.github.io/neurosurgical-anatomy-atlas/**

**For education only. Not for clinical use.**

## What's in it

- **Anatomy:** 300+ labelled structures (cortex by gyrus, deep nuclei, ventricles, brainstem, cerebellar lobules), plus 108 arteries, 13 dural sinuses and deep veins, the falx and tentorium, cranial nerves II–XII and 27 bones. Peel layers, fade, isolate, and cut with an MRI slice.
- **Linked MRI:** T1 and T2 with a label overlay. Click on the MRI to select a structure, including the skull bones.
- **Approaches:** 12 approaches (Kocher and Frazier EVD, transcallosal, pterional, retrosigmoid, telovelar, endonasal, STN/GPi/Vim DBS, amygdalohippocampectomy, supracerebellar infratentorial). Each is planned on this head using landmarks measured on the head itself. The skull-base and open approaches follow Rhoton; the EVD and DBS plans follow standard practice, because Rhoton does not cover them. Each has pass/fail checks and a list of every structure the trajectory crosses.
- **Quiz:** name-it and find-it modes.
- **Phones and tablets:** a touch layout with the 3D view and the linked MRI on one screen, a panel that swipes up for details, slice sliders, and pinch, pan and double-tap gestures. Touch devices fetch the 4 MB T2 scan only when it is asked for.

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
   python3 -I tools/neurovascular.py
   python3 -I tools/plan_approaches.py
   node tools/build.js
   ```

`data/bp3d_index.json` (the structure index built from the BodyParts3D parts list) and `data/bp3d_affine.json` (the fitted transform) are committed, so step 2 can be re-run without the parts list. `tools/rhoton_audit.py` prints extra anatomical measurements for checking. `tools/plan_approaches.py` also writes `data/approach_report.txt`, a plain-text log of every landmark, trajectory and check.

## Notes on accuracy

- Each structure's card says how it was placed:
  - **Segmented** on this MRI (brain, ventricles, muscles; SPL/PNL labels).
  - **Traced** on this MRI: ICA, M1, A1/A2, P1/P2, SCA, vertebral and basilar arteries, the main dural sinuses, internal cerebral veins, falx, tentorium, and the visible courses of cranial nerves III and V–X. Traced by hand-placed points refined on the T2 flow voids, not by an expert reader.
  - **Modelled** from Rhoton's description between points seen on the MRI: AICA, PICA, basal veins, superior petrosal sinuses, CN IV, XI, XII and the V1–V3 divisions. The fine path is approximate.
  - **Fitted** from another body (BodyParts3D): the skull, smaller arterial branches, orbital nerves and eye parts. Branches were moved to follow the traced trunks and lifted out of the brain, so their exact course is not this person's. The skull was adjusted to enclose the brain and sinuses.
- The Approaches tab lists this head's measurements beside Rhoton's. Several fall outside his ranges and are flagged: the right temporal horn sits 37 mm behind the pole (25–30), A1 is 20 and 23 mm long (7–18), the chiasm is 6.6 mm from the anterior commissure (8–12), and the nostril-to-pituitary distance is 102 mm (110–120).
- The inion is placed by Rhoton's rule, about 1 cm below the lower edge of the torcula, not measured independently.
- The atlas STN label sits about 6 mm medial to the usual target, so the STN plan uses standard indirect coordinates from the mid-commissural point instead.
- **Kocher's point:** placed 1 cm in front of the coronal suture in the mid-pupillary line (11 mm in front, 29 mm off midline here). The planned line runs to the foramen of Monro: ventricle at about 55 mm, foramen at 71 mm, 6° off the skull normal. This is standard ventriculostomy teaching, not from Rhoton. The classic freehand aim (medial canthus plus ear canal) misses this volunteer's normal-sized ventricles by about 10 mm laterally. You can toggle it on to see this; it works when the ventricles are dilated.

## Sources and licences

- **SPL/PNL Multi-modality MRI-based Atlas of the Brain:** Halle M, Talos IF, Jakab M, Makris N, Meier D, Wald L, Fischl B, Kikinis R. Surgical Planning Laboratory and Psychiatry Neuroimaging Laboratory, Brigham and Women's Hospital. Used under the 3D Slicer Contribution and Software License Agreement, Part B; the full text is in `licenses/SLICER_LICENSE_PART_B.txt`, and the modifications are listed in `dist/credits.html`. This product is not endorsed by Brigham and Women's Hospital, the contributors or their funders.
- **BodyParts3D**, © The Database Center for Life Science, licensed under CC BY 4.0. Selected structures were simplified and fitted to the atlas head.
- **Rhoton AL Jr, *Cranial Anatomy and Surgical Approaches*** (2003) is the reference for relationships, measurements and the open approaches. Facts are paraphrased and cited by chapter and page of the one-volume PDF; no text or figures are reproduced, and no endorsement is implied.
- Radiopaedia is linked for further reading only; none of its images are included.
