# Neurosurgical anatomy atlas

An interactive 3D head-and-brain atlas for learning neurosurgical anatomy. It is built on the real 3T MRI and expert label map of one healthy volunteer, with the main arteries, dural sinuses and cranial nerves traced or modelled on the same MRI and a skull fitted around it. Every structure you click is linked to axial, coronal and sagittal MRI views.

**Live site: https://shreyasannagiri.github.io/neurosurgical-anatomy-atlas/**

**For education only. Not for clinical use.**

## What's in it

- **Anatomy:** 300+ labelled structures (cortex by gyrus, deep nuclei, ventricles, brainstem, cerebellar lobules), plus 108 arteries, 13 dural sinuses and deep veins, the falx and tentorium, cranial nerves II–XII, the cochlea and semicircular canals, and 27 bones. Peel layers, fade and isolate.
- **Scrolling through the 3D model:** cut the model axially, coronally or sagittally and scroll the cut through the head, with the MRI following. The cut face is filled from the label map and stays clickable; sulci, ventricles and cisterns stay open, so the anatomy behind the cut shows in depth. Vessels, nerves and deep nuclei can be raised out of the cut. The MRI can be laid on the cut face instead.
- **Any angle:** drag to turn the model without limits, and tilt it with Alt-drag, `[` `]`, or a two-finger twist.
- **Operating position and microscope:** lay the head on the table and set the face turn, body roll, chin, top of the head and table with sliders. Each approach starts from its own position: where Rhoton gives an angle it is used and cited, otherwise the numbers are typical settings and say so. The microscope view looks down the opened corridor with the same side up as the seated surgeon sees, can be swung around the target, and reports its angle from vertical and whether the target is still inside the opening. The covered body and the table are drawn for orientation only.
- **Linked MRI:** T1 and T2 with a label overlay. Click on the MRI to select a structure, including the skull bones.
- **Skin to brain, and an animated opening:** with the head positioned, step through skin, muscle, skull, brain and deeper layers with the planned opening drawn on. Each approach can be played or scrubbed: three-pin head clamp, skin flap and clips, muscle, stepped burr holes, craniotome cut, bone flap, tack-up sutures, dura, pulsing brain, suction and bipolar, brain retraction, target; then closing with dural sutures, burr hole covers, plates, screws and staples (sequence and hardware after Rhoton, pp. 9–19 and 44–47; instrument shapes are generic, plate positions illustrative). Flaps peel from the free edge, and the brain is displaced by a simple geometric rule, not a tissue-mechanics simulation. Every labelled gyrus or cerebellar lobule belongs to one bank of a fissure or sulcus and moves whole, pressed flat against the spatula; none is split. Only white matter (and the corpus callosum) is opened, on routes to the ventricles. The two routes that Rhoton describes through a gyrus (middle frontal, superior parietal) are drawn opening the sulcus beside it instead. Where fewer than five screws would find skull, the bone is left out. The pieces are the model's own skin, muscle and skull. The outlines are simplified (horseshoe flaps, round bone flap). Where Rhoton says which side the dural flap is based on (pp. 666, 677, 686, 694, 696) it folds that way; elsewhere it follows the skin flap.
- **Approaches:** 47 approaches in seven groups, with a filter: ventricular and pineal, frontal/orbital/Sylvian, temporal, midline skull base, temporal bone and cerebellopontine angle, fourth ventricle and foramen magnum, and DBS. Each is planned on this head: the target is read on the MRI, the entry follows Rhoton's landmarks, and the checks show what the line clears or crosses. EVD and DBS plans follow standard practice, which Rhoton does not cover. Each has a picture made from this head's 3D model (not from Rhoton's figures), a microscope view with the corridor cleared, and a cut along the path.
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
   python3 -I tools/retrace_nuclei.py
   python3 -I tools/prep_bp3d.py
   python3 -I tools/neurovascular.py
   python3 -I tools/plan_approaches.py
   node tools/build.js
   ```
3. Redraw the approach pictures in `dist/img/` if anything they show has changed: serve `dist/` on port 8767, run `python3 tools/approach_pictures.py dist/img`, and follow the note at the top of that file.

`data/bp3d_index.json` (the structure index built from the BodyParts3D parts list) and `data/bp3d_affine.json` (the fitted transform) are committed, so step 2 can be re-run without the parts list. `tools/rhoton_audit.py` prints extra anatomical measurements for checking. `tools/plan_approaches.py` (which runs `tools/plan_rhoton.py`) also writes `data/approach_report.txt`, a plain-text log of every landmark, trajectory and check.

## Notes on accuracy

- Each structure's card says how it was placed:
  - **Segmented** on this MRI (brain, ventricles, muscles; SPL/PNL labels).
  - **Traced** on this MRI: ICA, M1, A1/A2, P1/P2, SCA, vertebral and basilar arteries, the main dural sinuses, internal cerebral veins, vein of Galen, cochlea and semicircular canals, falx, tentorium, and the visible courses of cranial nerves III and V–X. Traced by hand-placed points refined on the T2 flow voids, not by an expert reader.
  - **Modelled** from Rhoton's description between points seen on the MRI: AICA, PICA, basal veins, superior petrosal sinuses, CN IV, XI, XII and the V1–V3 divisions. The fine path is approximate.
  - **Fitted** from another body (BodyParts3D): the skull, smaller arterial branches, orbital nerves and eye parts. Branches were moved to follow the traced trunks and lifted out of the brain, so their exact course is not this person's. The skull was adjusted to enclose the brain and sinuses.
- The Approaches tab lists this head's measurements beside Rhoton's. Several fall outside his ranges and are flagged: the right temporal horn sits 37 mm behind the pole (25–30), A1 is 20 and 23 mm long (7–18), and the chiasm is 6.6 mm from the anterior commissure (8–12).
- The inion is placed by Rhoton's rule, about 1 cm below the lower edge of the torcula, not measured independently.
- The subthalamic and red nuclei in the original label map did not match the dark nuclei on the T2, so both were re-traced from the T2 (`tools/retrace_nuclei.py`). The STN plan now targets the nucleus directly and shows the standard 12 / −2 / −4 coordinate beside it.
- In the approach pictures, brain that fills the corridor and small arterial branches are taken out so the main vessels and nerves can be seen. Their labels are read back from the rendered structures.
- Every target was checked by eye in three planes on T1 and T2. The lines are straight and simplified: real operations retract, drill and change angle, so brain or bone on the line is often moved or removed rather than crossed.
- The scan ends at the nostril in front and in the upper neck below. Endonasal and transcervical distances are therefore shorter than in life.
- **Kocher's point:** placed 1 cm in front of the coronal suture in the mid-pupillary line (11 mm in front, 29 mm off midline here). The planned tip lies in the CSF of the right frontal horn, just in front of the foramen of Monro, 63 mm from the scalp. This is standard ventriculostomy teaching, not from Rhoton. The classic freehand aim (medial canthus plus ear canal) misses this volunteer's normal-sized ventricles by about 10 mm laterally. You can toggle it on to see this; it works when the ventricles are dilated.

## Sources and licences

- **SPL/PNL Multi-modality MRI-based Atlas of the Brain:** Halle M, Talos IF, Jakab M, Makris N, Meier D, Wald L, Fischl B, Kikinis R. Surgical Planning Laboratory and Psychiatry Neuroimaging Laboratory, Brigham and Women's Hospital. Used under the 3D Slicer Contribution and Software License Agreement, Part B; the full text is in `licenses/SLICER_LICENSE_PART_B.txt`, and the modifications are listed in `dist/credits.html`. This product is not endorsed by Brigham and Women's Hospital, the contributors or their funders.
- **BodyParts3D**, © The Database Center for Life Science, licensed under CC BY 4.0. Selected structures were simplified and fitted to the atlas head.
- **Rhoton AL Jr, *Cranial Anatomy and Surgical Approaches*** (2003) is the reference for relationships, measurements and the open approaches. Facts are paraphrased and cited by chapter and page of the one-volume PDF; no text or figures are reproduced, and no endorsement is implied.
- Radiopaedia is linked for further reading only; none of its images are included.
