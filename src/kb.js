// Knowledge base: systems, names, colours, descriptions and surgical approaches.
var KB = (function () {
  // layer: peel depth at which the system disappears (0 skin … 5 deep)
  var SYS = [
    ['skin', 'Skin', 0, [224, 178, 152]],
    ['muscle', 'Muscles of head & neck', 1, [172, 72, 60]],
    ['bone', 'Skull & cervical spine', 2, [228, 219, 196]],
    ['eye', 'Eye & orbit', 2, [236, 231, 222]],
    ['dura', 'Dura (falx & tentorium)', 2, [196, 178, 160]],
    ['cortex', 'Cerebral cortex', 3, [226, 176, 164]],
    ['cereb', 'Cerebellum', 3, [214, 160, 146]],
    ['brainstem', 'Brainstem', 3, [222, 196, 176]],
    ['nerve', 'Cranial nerves & visual pathway', 3, [240, 204, 96]],
    ['artery', 'Arteries', 4, [200, 46, 42]],
    ['vein', 'Dural sinuses & deep veins', 4, [70, 98, 176]],
    ['wm', 'White matter', 4, [242, 234, 216]],
    ['tracts', 'Commissures & tracts', 5, [246, 240, 226]],
    ['basal', 'Basal ganglia & related nuclei', 5, [178, 150, 138]],
    ['thal', 'Thalamus', 5, [196, 160, 150]],
    ['limbic', 'Hippocampus & amygdala', 5, [210, 176, 112]],
    ['hypo', 'Hypothalamus, pituitary & pineal', 5, [214, 150, 140]],
    ['vent', 'Ventricles', 5, [96, 160, 218]]
  ];
  var LAYERS = ['Skin', 'Muscle', 'Skull', 'Brain', 'White matter', 'Deep'];
  var LOBE = {
    frontal: /superior frontal|middle frontal|inferior frontal|lateral orbital|straight gyrus|frontal pole|precentral|paracentral/,
    parietal: /postcentral|superior parietal|inferior parietal|supramarginal|precuneus/,
    temporal: /temporal|fusiform|parahippocampal|ambiens/,
    occipital: /occipital|lingual|cuneus|visual cortex/,
    limbic: /cingulate/,
    insula: /insula|limen/
  };
  var LOBE_TINT = { frontal: [228, 176, 166], parietal: [224, 182, 160], temporal: [230, 168, 156], occipital: [220, 174, 172], limbic: [216, 164, 168], insula: [232, 182, 160] };

  function spl(v, raw) {
    var n = raw.toLowerCase(), sys = 'tracts', lobe = '';
    if ((v >= 1000 && v < 1100) || (v >= 2000 && v < 2100)) { sys = 'cortex'; for (var k in LOBE) if (LOBE[k].test(n)) { lobe = k; break; } }
    else if (v === 2 || v === 41) sys = 'wm';
    else if ([3004, 142, 3005, 3007, 100, 200, 500, 501].indexOf(v) >= 0) sys = 'tracts';
    else if ([11, 50, 12, 51, 13, 52, 25, 83, 26, 58, 3000, 3001, 390, 391, 66, 71, 79, 84].indexOf(v) >= 0) sys = 'basal';
    else if ([17, 53, 18, 54].indexOf(v) >= 0) sys = 'limbic';
    else if (v >= 502 && v <= 525) sys = 'thal';
    else if ((v >= 380 && v <= 389) || [3002, 3003, 3008, 3011, 3012, 72].indexOf(v) >= 0) sys = 'hypo';
    else if ([4, 5, 43, 44, 24, 19, 15, 96].indexOf(v) >= 0) sys = 'vent';
    else if ([40, 35, 61].indexOf(v) >= 0 || (v >= 3020 && v <= 3033)) sys = 'brainstem';
    else if (v >= 300 && v <= 367) sys = 'cereb';
    else if (v === 7 || v === 46) sys = 'cereb';
    else if (v >= 371 && v <= 377) sys = 'cereb';
    else if ([77, 215, 85, 78, 216].indexOf(v) >= 0) sys = 'nerve';
    else if (v === 4027 || v === 4028 || (v >= 4011 && v <= 4022)) sys = 'eye';
    else if (v >= 4000) sys = 'muscle';
    var layer = null;
    if (v === 7 || v === 46) layer = 4;           // cerebellar white matter
    if (v >= 371 && v <= 377) layer = 5;          // deep cerebellar nuclei
    return { sys: sys, lobe: lobe, layer: layer };
  }

  var LOB = { 'I II': ['I–II', 'lingula'], 'III': ['III', 'central lobule'], 'IV': ['IV', 'culmen (anterior lobe)'], 'V': ['V', 'culmen (anterior lobe)'], 'VI': ['VI', 'declive / simple lobule'],
    'VIIAf': ['VIIAf', 'folium'], 'VIIAt': ['VIIAt', 'tuber'], 'VIIA crusI': ['Crus I', 'superior semilunar lobule'], 'VIIA crusII': ['Crus II', 'inferior semilunar lobule'],
    'VIIB': ['VIIB', 'paramedian (gracile) lobule'], 'VIIIA': ['VIIIA', 'biventral lobule / pyramis'], 'VIIIB': ['VIIIB', 'biventral lobule / pyramis'], 'IX': ['IX', 'tonsil / uvula'], 'X': ['X', 'flocculonodular lobe'] };
  var ZONE = { v: 'vermis', m: 'paravermis', l: 'hemisphere', l1: 'hemisphere', l2: 'hemisphere' };

  function pretty(raw) {
    var s = ' ' + raw + ' ', side = '';
    if (/ left /i.test(s)) side = 'L'; else if (/ right /i.test(s)) side = 'R';
    var b = s.replace(/ (left|right)(?= )/gi, '').replace(/\s+/g, ' ').trim();
    var m = b.match(/^(I II|III|IV|V|VI|VIIAf|VIIAt|VIIA crusI|VIIA crusII|VIIB|VIIIA|VIIIB|IX|X) (v|m|l|l1|l2)$/);
    if (m) { var L = LOB[m[1]]; b = 'Cerebellar lobule ' + L[0] + ' (' + ZONE[m[2]] + (m[2] === 'l2' ? ', inferior part' : m[2] === 'l1' ? ', superior part' : '') + ') — ' + L[1]; }
    var rep = [[/^part of midbrain$/, 'Midbrain'], [/^visual cortex$/, 'Pericalcarine cortex (V1)'], [/^FaGE nuclei$/, 'Fastigial, globose & emboliform nuclei'],
      [/^superior temporal gyrus \(banks of superior temporal sulcus\)$/, 'Banks of the superior temporal sulcus'], [/^inferior parietal lobule$/, 'Inferior parietal lobule (angular gyrus)'],
      [/^straight gyrus$/, 'Gyrus rectus (straight gyrus)'], [/^visual cortex$/, 'Pericalcarine cortex'], [/^pellucid septum$/, 'Septum pellucidum'], [/^aqueduct$/, 'Cerebral aqueduct'],
      [/^infundibulum of neurohypophysis$/, 'Infundibulum (pituitary stalk)'], [/^Dentate nucleus$/, 'Dentate nucleus'], [/^white matter of hemisphere of cerebellum$/, 'Cerebellar white matter'],
      [/^white matter of cerebral hemisphere$/, 'Cerebral white matter'], [/^globus pallidus pars externa$/, 'Globus pallidus externus (GPe)'], [/^globus pallidus pars interna$/, 'Globus pallidus internus (GPi)'],
      [/^subthalamic nucleus$/, 'Subthalamic nucleus (STN)'], [/^ventral lateral thalamic nucleus$/, 'Ventral lateral nucleus (VL / Vim)'], [/^ventral posterolateral thalamic nucleus$/, 'Ventral posterolateral nucleus (VPL)'],
      [/^ventral posteromedial thalamic nucleus$/, 'Ventral posteromedial nucleus (VPM)'], [/^anterior part of middle frontal gyrus$/, 'Middle frontal gyrus, anterior part'], [/^posterior part of middle frontal gyrus$/, 'Middle frontal gyrus, posterior part'],
      [/^opercular part of inferior frontal gyrus$/, 'Inferior frontal gyrus, pars opercularis'], [/^triangular part of inferior frontal gyrus$/, 'Inferior frontal gyrus, pars triangularis'], [/^orbital part of inferior frontal gyrus$/, 'Inferior frontal gyrus, pars orbitalis'],
      [/^caudal part of anterior cingulate gyrus$/, 'Anterior cingulate gyrus, caudal part'], [/^rostral part of anterior cingulate gyrus$/, 'Anterior cingulate gyrus, rostral part'], [/^isthmus of cingulate gyrus$/, 'Cingulate isthmus'],
      [/^fornix of forebrain$/, 'Fornix'], [/^temporal horn of lateral ventricle$/, 'Lateral ventricle, temporal horn'], [/^lateral ventricle$/, 'Lateral ventricle'], [/^levator palpebrae superioris$/, 'Levator palpebrae superioris']];
    for (var i = 0; i < rep.length; i++) if (rep[i][0].test(b)) { b = b.replace(rep[i][0], rep[i][1]); break; }
    b = b.charAt(0).toUpperCase() + b.slice(1);
    return { base: b, side: side };
  }

  // name pattern -> description key (first match wins)
  var MAP = [
    [/trigeminal nerve/, 'cn5'], [/maxillary nerve/, 'v2n'], [/mandibular nerve/, 'v3n'], [/facial nerve/, 'cn7'], [/vestibulocochlear/, 'cn8'], [/glossopharyngeal/, 'cn9'], [/vagus/, 'cn10'], [/accessory nerve/, 'cn11'], [/hypoglossal/, 'cn12'],
    [/falx/, 'falx'], [/superior sagittal sinus/, 'sss'], [/straight sinus/, 'straight'], [/transverse sinus/, 'tsinus'], [/sigmoid sinus/, 'ssinus'], [/petrosal sinus/, 'sps'], [/vein of galen/, 'galen'], [/internal cerebral vein/, 'icv'], [/basal vein/, 'bvr'],
    [/precentral gyrus/, 'precentral'], [/postcentral gyrus/, 'postcentral'], [/superior frontal gyrus/, 'sfg'], [/middle frontal gyrus/, 'mfg'], [/opercular/, 'ifg_op'], [/triangular/, 'ifg_tri'],
    [/pars orbitalis|orbital part/, 'ifg_orb'], [/lateral orbital|orbital gyrus/, 'orbitofrontal'], [/rectus \(|straight gyrus/, 'rectus'], [/paracentral/, 'paracentral'], [/anterior cingulate/, 'acc'],
    [/posterior cingulate|isthmus/, 'pcc'], [/frontal pole/, 'frontalpole'], [/superior parietal/, 'spl'], [/supramarginal/, 'smg'], [/inferior parietal|angular/, 'angular'], [/precuneus/, 'precuneus'],
    [/transverse temporal/, 'heschl'], [/banks of the superior temporal/, 'sts'], [/superior temporal/, 'stg'], [/middle temporal/, 'mtg'], [/inferior temporal/, 'itg'], [/fusiform/, 'fusiform'],
    [/parahippocampal|ambiens/, 'parahip'], [/temporal pole/, 'tpole'], [/precuneus/, 'precuneus'], [/cuneus/, 'cuneus'], [/lingual/, 'lingual'], [/lateral occipital|occipital lobe/, 'latocc'], [/pericalcarine/, 'v1'],
    [/limen/, 'limen'], [/insula/, 'insula'], [/caudate/, 'caudate_h'], [/putamen/, 'putamen'], [/\(gpe\)/, 'gpe'], [/\(gpi\)|globus pallidus/, 'gpi'], [/anterior thalamic/, 'thal_ant'], [/dorsomedial/, 'thal_md'],
    [/ventral lateral|ventral anterior/, 'thal_vl'], [/\(vpl\)|\(vpm\)/, 'thal_vp'], [/pulvinar/, 'pulvinar'], [/lateral geniculate/, 'lgn'], [/medial geniculate/, 'mgn'], [/centromedian/, 'cm'],
    [/lateral dorsal|lateral posterior thalamic/, 'ldlp'], [/internal medullary lamina/, 'iml'], [/\(stn\)/, 'stn'], [/red nucleus/, 'rednuc'], [/substantia nigra/, 'sn'], [/hypothalamus/, 'hypothal'],
    [/mammillothalamic/, 'mtt'], [/mammillary/, 'mamm'], [/amygdala/, 'amyg'], [/hippocampus/, 'hippo'], [/claustrum/, 'claustrum'], [/accumbens/, 'accumbens'], [/corpus callosum/, 'cc_body'],
    [/commissure of fornix|^fornix|fornix/, 'fornix'], [/anterior commissure/, 'ac'], [/septum pellucidum/, 'septum'], [/temporal horn/, 'lv_temp'], [/lateral ventricle/, 'lv_body'], [/third ventricle/, 'v3'],
    [/aqueduct/, 'aqueduct'], [/fourth ventricle/, 'v4'], [/brachi.*colliculus/, 'brachium'], [/colliculus/, 'tectum'], [/^midbrain/, 'tegmentum'], [/^pons/, 'pons'], [/medulla/, 'medulla'],
    [/cerebellar white/, 'cb_wm'], [/dentate/, 'dentate'], [/fastigial/, 'fage'], [/lobule .*\(vermis/, 'vermis'], [/lobule (ix|x) |tonsil|flocculo/, 'tonsil'], [/cerebellar lobule/, 'cb_ctx'],
    [/adenohypophysis/, 'pit_a'], [/neurohypophysis/, 'pit_p'], [/infundibulum/, 'stalk'], [/optic chiasm/, 'chiasm'], [/optic nerve/, 'optnerve'], [/optic tract/, 'opttract'], [/pineal/, 'pineal'],
    [/cerebral white/, 'wm'], [/internal carotid/, 'ica'], [/ophthalmic artery/, 'ophth_a'], [/anterior choroidal/, 'achor'], [/anterolateral central|lenticulostriate/, 'lsa'],
    [/middle cerebral|frontobasal|prefrontal artery|precentral sulcus|central sulcus|postcentral sulcus|parietal artery|temporal artery|angular gyrus|temporal branch/, 'mca'],
    [/anterior cerebral|pericallosal|callosomarginal|medial frontobasal/, 'aca'], [/anterior communicating/, 'acom'], [/posterior communicating/, 'pcom'], [/basilar/, 'basilar'], [/pontine artery/, 'pontine'],
    [/vertebral artery/, 'vert'], [/thalamoperforating|thalamogeniculate|posteromedial central/, 'thalperf'], [/choroidal artery/, 'pchor'],
    [/posterior cerebral|occipital artery|splenial/, 'pca'], [/superior cerebellar/, 'sca'], [/anterior inferior cerebellar/, 'aica'], [/posterior inferior cerebellar/, 'pica'], [/spinal artery/, 'asa'],
    [/tentorium/, 'tent'], [/oculomotor/, 'cn3'], [/trochlear nerve/, 'cn4'], [/ophthalmic nerve|frontal nerve|supra-orbital|supratrochlear|nasociliary|lacrimal nerve|ethmoidal nerve|infratrochlear|ciliary nerve/, 'v1n'],
    [/ciliary ganglion/, 'ciliary'], [/abducens/, 'cn6'], [/frontal bone/, 'b_frontal'], [/parietal bone/, 'b_parietal'], [/temporal bone/, 'b_temporal'], [/occipital bone/, 'b_occipital'], [/sphenoid bone/, 'b_sphenoid'],
    [/^ethmoid/, 'b_ethmoid'], [/maxilla/, 'b_maxilla'], [/mandible/, 'b_mandible'], [/zygomatic bone/, 'b_zygoma'], [/^atlas/, 'b_atlas'], [/^axis/, 'b_axis'], [/vertebra/, 'b_c3'], [/hyoid/, 'b_hyoid'],
    [/nasal bone|lacrimal bone|palatine bone|vomer|concha/, 'b_face'], [/teeth/, 'teeth'], [/eyeball/, 'eyeball'], [/lens|cornea|iris/, 'eyeparts'], [/lacrimal gland/, 'lacrimal'],
    [/rectus$|oblique$/, 'eom'], [/levator palpebrae/, 'lps'], [/temporalis/, 'temporalis'], [/masseter/, 'masseter'], [/pterygoid/, 'pterygoid'], [/sternocleidomastoid/, 'scm'], [/trapezius/, 'trapezius'],
    [/splenius|semispinalis|longissimus/, 'neckext'], [/rectus capitis|oblique capitis/, 'subocc'], [/longus|scalen/, 'prevert'], [/tongue|glossus/, 'tongue'], [/veli palatini|palato|uvula|constrictor|stylopharyngeus/, 'pharynx'],
    [/zygomaticus|nasalis|levator labii|buccinator/, 'facial'], [/digastric|stylohyoid/, 'suprahyoid'], [/^skin/, 'skin']
  ];

  // descriptions not in the earlier write-ups: [description, pearl, deficit]
  var NEW = {
    insula: ['Insula: cortex in the floor of the Sylvian fissure, covered by the frontal, parietal and temporal opercula.', 'The M2 branches run on its surface. The lenticulostriate arteries limit resection at its medial edge.', 'Lenticulostriate stroke'],
    v4: ['Fourth ventricle: tent-shaped, with the pons and medulla as floor and the cerebellum as roof. The lower roof is the tela choroidea and inferior medullary velum.', 'Opening the tela alone usually exposes the full floor; adding the velum shows the upper roof. The vermis need not be split.', ''],
    lv_temp: ['Temporal (inferior) horn: the hippocampus is its floor and the amygdala its front wall. Its tip lies about 2.5–3 cm behind the temporal pole.', 'On this brain the left tip is 28 mm and the right 37 mm behind the pole: measure on the scan before a temporal corticotomy.', ''],
    pica: ['Posterior inferior cerebellar artery: from the vertebral artery, around the medulla among the CN IX–XII rootlets, down and up around the tonsil, then through the telovelotonsillar cleft to the cerebellar surface.', 'Five segments: anterior medullary, lateral medullary, tonsillomedullary, telovelotonsillar, cortical. The first three give brainstem perforators.', 'Lateral medullary syndrome'],
    sca: ['Superior cerebellar artery: leaves the basilar just below P1 (average 2.5 mm), circles the upper pons and midbrain below CN III and IV and above CN V, and splits into rostral and caudal trunks.', 'Its loop over the trigeminal root is the usual contact in trigeminal neuralgia.', 'Cerebellar infarction'],
    pca: ['Posterior cerebral artery: P1 runs from the basilar tip to the PComm (3–14 mm); P2 circles the midbrain through the crural and ambient cisterns to the quadrigeminal cistern.', 'CN III passes just below it. Tentorial herniation can trap it against the edge.', 'Contralateral hemianopia'],
    basilar: ['Basilar artery: starts where the vertebral arteries join near the pontomedullary junction and runs up the front of the pons to the interpeduncular cistern.', 'The tip lies 0–14 mm (average 8) from the mamillary bodies. Its height decides the approach to a basilar aneurysm.', 'Brainstem stroke'],
    acom: ['Anterior communicating artery: joins the two A1 segments in front of the lamina terminalis, usually above the chiasm.', 'Its perforators supply the hypothalamus and fornix region; losing them causes memory and personality change.', ''],
    aca: ['Anterior cerebral artery: A1 passes medially above the optic nerve or chiasm (about 13 mm, range 7–18) to the anterior communicating artery; beyond it the artery climbs in front of the lamina terminalis and follows the corpus callosum.', 'The callosal incision is made between the two pericallosal arteries.', 'Contralateral leg weakness'],
    ica: ['Internal carotid artery: neck, petrous canal, cavernous sinus, then the supraclinoid part, which ends below the anterior perforated substance, lateral to the chiasm, by dividing into ACA and MCA.', 'The triangle between optic nerve, carotid and A1 is one of the main windows to the sella and basilar tip.', 'Hemispheric stroke'],
    bvr: ['Basal vein (of Rosenthal): forms below the anterior perforated substance, runs back around the peduncle above the PCA, and ends in the internal cerebral or great vein.', 'Seen above the PCA in the ambient cistern in subtemporal and temporal-horn exposures.', ''],
    icv: ['Internal cerebral vein: begins just behind the foramen of Monro, runs back in the velum interpositum (roof of the third ventricle) and passes above the pineal to the vein of Galen.', 'The pair lies directly beneath the fornix, so it is the next layer after a transchoroidal opening.', 'Deep venous infarction'],
    galen: ['Great cerebral vein (of Galen): short trunk formed by the internal cerebral and basal veins. It curves up under the splenium to the straight sinus at the tentorial apex.', 'It lies above the pineal: work below it in the supracerebellar route.', 'Deep venous infarction'],
    sps: ['Superior petrosal sinus: runs along the petrous ridge in the tentorial edge, joining the cavernous sinus to the transverse–sigmoid junction.', 'The superior petrosal veins drain into it near the trigeminal root and are at risk when exposing CN V.', ''],
    ssinus: ['Sigmoid sinus: curves down behind the mastoid from the transverse sinus to the jugular bulb.', 'Its back edge is the front limit of the retrosigmoid opening. Behind its upper half lie V and the SCA; behind its lower half, the VII exit zone.', 'Venous infarction'],
    tsinus: ['Transverse sinus: from the torcula, runs laterally in the attached edge of the tentorium to the sigmoid sinus. The right is usually larger.', 'The asterion lies over the lower half of its junction with the sigmoid sinus, so a burr hole below the asterion opens beneath it.', 'Venous infarction'],
    straight: ['Straight sinus: begins behind the splenium where the vein of Galen meets the inferior sagittal sinus, and runs down the falx–tentorium junction to the torcula.', 'It is the roof of the midline supracerebellar route and usually drains more to the left transverse sinus.', 'Venous infarction'],
    sss: ['Superior sagittal sinus: runs in the upper edge of the falx, triangular in cross-section, back to the torcula.', 'It usually drains mainly into the right transverse sinus, as it does on this MRI. Midline flaps expose it; the bridging veins entering it limit retraction.', 'Venous infarction'],
    tent: ['Tentorium cerebelli: roof of the posterior fossa. It slopes down from its apex to the occipital, temporal and sphenoid bones; only the free edge around the midbrain is unattached.', 'CN IV runs just under the free edge. The uncus herniates over it.', ''],
    falx: ['Falx cerebri: midline dural fold between the hemispheres. Behind the tentorial apex it joins the upper surface of the tentorium.', 'It holds the superior sagittal sinus in its upper edge, the inferior sagittal sinus in its lower edge and the straight sinus where it meets the tentorium.', ''],
    cn12: ['Hypoglossal nerve: rootlets leave the medulla in front of the olive, cross behind the vertebral artery and converge on the hypoglossal canal.', 'About 5 mm of condyle covers the canal from below, one-third of the way forward from its back edge. That marks how far the condyle can safely be drilled.', 'Tongue deviates to the injured side'],
    cn11: ['Accessory nerve: cranial rootlets from the medulla and a spinal root that climbs through the foramen magnum behind the vertebral artery to the jugular foramen.', 'The spinal root is one of the first nerves met in a far-lateral exposure.', 'Shoulder droop'],
    cn10: ['Vagus nerve: a row of rootlets behind the olive, below CN IX, converging on the jugular foramen with CN XI.', 'PICA usually winds between or around these rootlets on its way back to the tonsil.', 'Hoarseness, dysphagia'],
    cn9: ['Glossopharyngeal nerve: leaves the medulla behind the upper olive as one or two rootlets and enters the neural part of the jugular foramen above the vagus.', 'A small dural septum separates it from the vagus at the foramen, which identifies it at surgery.', 'Loss of gag, throat pain'],
    cn8: ['Vestibulocochlear nerve: enters the brainstem just behind the facial nerve. In the meatus the cochlear nerve lies in front and below, the two vestibular nerves behind.', 'AICA passes around, or between, VII and VIII and gives the labyrinthine and subarcuate branches here.', 'Deafness, vertigo'],
    cn7: ['Facial nerve: emerges where the pontomedullary sulcus ends laterally, 1–2 mm in front of CN VIII, and runs with it to the anterosuperior part of the internal acoustic meatus.', 'When tumour hides it, look 2–3 mm above the most rostral glossopharyngeal rootlet at the brainstem. Hemifacial spasm: look for an artery at this exit zone.', 'Facial paralysis'],
    v3n: ['Mandibular division (V3): drops from the ganglion through the foramen ovale into the infratemporal fossa.', 'The foramen ovale is the target for percutaneous trigeminal procedures.', 'Jaw numbness, weak chewing'],
    v2n: ['Maxillary division (V2): runs forward from the ganglion below the cavernous sinus to the foramen rotundum and pterygopalatine fossa.', 'It marks the lower edge of the lateral cavernous sinus wall.', 'Cheek and upper-lip numbness'],
    cn6: ['Abducens nerve: leaves the pontomedullary sulcus, climbs in front of the pons and pierces the dura at the petrous apex. It passes under the petrosphenoid (Gruber) ligament in Dorello’s canal, then runs inside the cavernous sinus between the carotid and V1.', 'It is the only one of these nerves running within the sinus rather than in its lateral wall. Raised pressure can stretch it: a false-localising sign.', 'Lateral gaze palsy'],
    cn5: ['Trigeminal root and ganglion: joins the side of the pons about halfway between its upper and lower borders, then runs forward over the petrous apex into Meckel’s cave.', 'V1 fibres lie rostromedial and V3 fibres caudolateral in the root. In trigeminal neuralgia the usual offender is the SCA, looping down onto the root.', 'Facial numbness'],
    cn3: ['Oculomotor nerve: leaves the medial side of the cerebral peduncle in the interpeduncular fossa, passes between the PCA above and the SCA below, then pierces the cavernous sinus roof a few millimetres behind the supraclinoid carotid.', 'It enters the sinus roof 2–7 mm (average 5) behind the first supraclinoid part of the carotid, so aneurysms at the PComm origin press on it.', 'Ptosis, “down and out” eye, dilated pupil'],
    frontalpole: ['Most anterior tip of the frontal lobe (Brodmann 10), part of the prefrontal cortex.', 'Frontal pole lesions can be clinically silent; bifrontal disease shows as abulia and disinhibition.', ''],
    sts: ['Cortex lining the banks of the superior temporal sulcus: multisensory integration, biological motion and face/voice processing.', 'The STS is a reliable landmark separating the superior and middle temporal gyri on axial and sagittal MRI.', ''],
    limen: ['Limen insulae: the threshold where the insula meets the anterior perforated substance at the Sylvian stem.', 'M1 bifurcates near the limen; it marks the anterior limit of a safe insular resection.', ''],
    lgn: ['Lateral geniculate body: thalamic relay of the visual pathway, receiving the optic tract and projecting the optic radiation.', 'Lesions give a contralateral homonymous (often wedge-shaped) field defect.', 'Contralateral homonymous hemianopia'],
    mgn: ['Medial geniculate body: thalamic relay of the auditory pathway from the inferior colliculus to Heschl gyrus.', 'Unilateral lesions rarely cause deafness because auditory input is bilateral.', ''],
    cm: ['Centromedian nucleus: intralaminar thalamic nucleus linked to the basal ganglia and arousal.', 'A neuromodulation target for generalised epilepsy and Tourette syndrome.', ''],
    ldlp: ['Lateral dorsal and lateral posterior thalamic nuclei: association nuclei linked to the cingulate and parietal cortex.', 'Lie dorsal to the ventral tier (VL, VPL), separated by the internal medullary lamina.', ''],
    iml: ['Internal medullary lamina: a sheet of white matter dividing the thalamus into anterior, medial and lateral nuclear groups.', 'Intralaminar nuclei (including centromedian) sit inside it.', ''],
    mtt: ['Mammillothalamic tract: links the mammillary bodies to the anterior thalamic nucleus in the Papez circuit.', 'Damage contributes to amnesia in thalamic strokes and Wernicke–Korsakoff syndrome.', 'Anterograde amnesia'],
    brachium: ['Brachia of the colliculi: fibre bundles linking the superior colliculus to the LGN and the inferior colliculus to the MGN.', 'They run along the lateral midbrain toward the thalamus.', ''],
    fage: ['Fastigial, globose and emboliform nuclei: deep cerebellar nuclei medial to the dentate, serving the vermis and paravermis.', 'The fastigial nucleus sits in the roof of the fourth ventricle — at risk in vermian approaches.', ''],
    ophth_a: ['Ophthalmic artery: first intradural branch of the ICA, entering the orbit below the optic nerve.', 'Its origin marks the start of the supraclinoid ICA; paraclinoid aneurysms arise nearby.', 'Monocular blindness'],
    achor: ['Anterior choroidal artery: thin ICA branch supplying the posterior limb of the internal capsule, optic tract and choroid plexus.', 'Clipping or sacrificing it causes hemiplegia, hemianaesthesia and hemianopia.', 'Contralateral hemiplegia'],
    lsa: ['Lenticulostriate (anterolateral central) arteries: perforators from M1 supplying the basal ganglia and internal capsule.', 'End arteries: injury gives capsular stroke. Preserve them during insular and Sylvian dissection.', 'Contralateral hemiplegia'],
    pontine: ['Pontine branches of the basilar artery: paramedian and circumferential perforators supplying the pons.', 'Occlusion causes pontine infarcts, up to locked-in syndrome.', ''],
    thalperf: ['Thalamoperforating and thalamogeniculate arteries: perforators from P1/PComm and P2 supplying the thalamus.', 'A single artery of Percheron can supply both medial thalami.', ''],
    pchor: ['Posterior choroidal arteries from the PCA: supply the choroid plexus, pulvinar and fornix.', 'They feed intraventricular tumours and AVMs at the atrium.', ''],
    aica: ['Anterior inferior cerebellar artery: usually a single branch of the basilar. It circles the pons near CN VI, VII and VIII and passes the flocculus to the middle cerebellar peduncle.', 'A loop often reaches or enters the internal acoustic meatus. Losing its labyrinthine branch costs hearing.', 'Deafness, ataxia'],
    asa: ['Anterior spinal artery: formed from both vertebral arteries, runs down the anterior median fissure.', 'Supplies the anterior two-thirds of the cord and the medial medulla.', ''],
    cn4: ['Trochlear nerve: arises below the inferior colliculus, the only cranial nerve from the back of the brainstem. It runs forward around the midbrain between the PCA and SCA, just under the free tentorial edge, and enters the cavernous sinus roof behind and lateral to CN III.', 'Find the nerve before cutting the tentorial edge: it lies directly beneath it.', 'Vertical diplopia'],
    v1n: ['Ophthalmic division of the trigeminal nerve (V1) and its branches: frontal, supraorbital, supratrochlear, lacrimal and nasociliary. V1 runs in the lower lateral wall of the cavernous sinus to the superior orbital fissure.', 'Supraorbital nerve injury in a frontal craniotomy causes forehead numbness. The corneal reflex rides on the nasociliary nerve.', 'Forehead / corneal numbness'],
    ciliary: ['Ciliary ganglion: parasympathetic ganglion behind the globe relaying CN III fibres to the pupil and lens.', 'Explains why a compressive CN III palsy blows the pupil.', ''],
    b_frontal: ['Frontal bone: forehead, orbital roofs and frontal sinus. It meets the zygoma at the frontozygomatic point on the lateral orbital rim, the front end of the Sylvian line.', 'The keyhole is just above that point: a burr hole there shows frontal dura above and periorbita below.', ''],
    b_parietal: ['Parietal bones: form the vault and meet at the sagittal suture over the superior sagittal sinus.', 'The central sulcus lies about 3.5–4.5 cm behind the coronal suture near the midline.', ''],
    b_temporal: ['Temporal bone: squama, mastoid and petrous parts, housing the ear and internal acoustic meatus.', 'The asterion, at its back corner, overlies the lower half of the transverse–sigmoid junction.', ''],
    b_occipital: ['Occipital bone: walls the posterior fossa and foramen magnum and carries the grooves of the transverse sinuses.', 'The inion is not the torcula: it sits about 1 cm below the lower edge of the confluence of sinuses.', ''],
    b_sphenoid: ['Sphenoid bone: sella, wings, clinoid processes and the sphenoid sinus (about 17 mm deep, range 12–23).', 'Removing the sphenoid ridge flattens the pterional route to the carotid and optic nerve.', ''],
    b_ethmoid: ['Ethmoid bone: cribriform plate, air cells and the lamina papyracea.', 'A thin cribriform plate explains anterior skull-base CSF leaks and anosmia after trauma.', ''],
    b_maxilla: ['Maxilla: upper jaw, maxillary sinus and floor of the orbit.', 'The endonasal corridor runs between the maxillae and the nasal septum to reach the sphenoid.', ''],
    b_mandible: ['Mandible: lower jaw, articulating with the temporal bone at the TMJ.', 'The condyle sits just in front of the external auditory canal — a landmark for lateral skull-base approaches.', ''],
    b_zygoma: ['Zygomatic bone: cheekbone and lateral orbital rim, linked to the temporal bone by the zygomatic arch.', 'Taking down the arch (orbitozygomatic approach) lowers the temporalis for a flatter view of the skull base.', ''],
    b_atlas: ['Atlas (C1): ring-shaped vertebra carrying the skull, with the vertebral artery in a groove on its posterior arch.', 'Stay within 1.5 cm of the midline on C1 posteriorly to avoid the vertebral artery.', ''],
    b_axis: ['Axis (C2): its dens projects up into the atlas ring, the pivot for head rotation.', 'Basilar invagination of the dens compresses the medulla.', ''],
    b_c3: ['Third cervical vertebra: a typical cervical vertebra with transverse foramina for the vertebral arteries.', '', ''],
    b_hyoid: ['Hyoid bone: U-shaped bone at C3, anchoring the tongue and suprahyoid muscles.', '', ''],
    b_face: ['Small facial bones: nasal, lacrimal, palatine, vomer and the inferior nasal conchae.', 'The vomer and septum are taken down to open a binostril endonasal corridor.', ''],
    teeth: ['Permanent teeth of the upper and lower jaws.', '', ''],
    eyeball: ['Globe: sclera, cornea, lens and vitreous, moved by six extraocular muscles.', 'On axial MRI the optic nerve, globe and chiasm line up in the orbitomeatal plane.', ''],
    eyeparts: ['Anterior parts of the eye: cornea, iris and lens.', '', ''],
    lacrimal: ['Lacrimal gland in the superolateral orbit, supplied by the lacrimal artery and nerve.', '', ''],
    eom: ['Extraocular muscles: four recti and two obliques moving the globe, innervated by CN III, IV and VI (LR6 SO4).', 'Muscle-cone anatomy guides the approach to orbital tumours.', 'Diplopia'],
    lps: ['Levator palpebrae superioris: raises the upper lid (CN III with a sympathetic Müller component).', 'Ptosis plus a blown pupil means a CN III palsy.', 'Ptosis'],
    temporalis: ['Temporalis: fan-shaped muscle of mastication over the temporal fossa, supplied by deep temporal arteries.', 'Interfascial dissection protects the frontal branch of the facial nerve in pterional approaches.', ''],
    masseter: ['Masseter: powerful elevator of the mandible over the ramus.', '', ''],
    pterygoid: ['Medial and lateral pterygoids: muscles of mastication in the infratemporal fossa (V3).', 'The infratemporal fossa approach works around them to reach the lateral skull base.', ''],
    scm: ['Sternocleidomastoid: inserts on the mastoid; supplied by CN XI.', 'Its mastoid insertion is reflected in retrosigmoid and far-lateral approaches.', ''],
    trapezius: ['Trapezius: large back muscle reaching the superior nuchal line; supplied by CN XI.', '', ''],
    neckext: ['Splenius, semispinalis and longissimus capitis: deep extensors of the head and neck.', 'Split in the avascular midline (ligamentum nuchae) for suboccipital approaches.', ''],
    subocc: ['Suboccipital muscles: rectus capitis posterior major/minor and the obliques, bounding the suboccipital triangle.', 'The vertebral artery runs in the suboccipital triangle over C1 — a key far-lateral landmark.', ''],
    prevert: ['Prevertebral muscles: longus colli and capitis, and the scalenes.', 'Retracted in anterior cervical approaches.', ''],
    tongue: ['Tongue and its extrinsic muscles (genioglossus, hyoglossus); motor supply from CN XII.', 'Tongue deviation points to the side of a CN XII lesion.', ''],
    pharynx: ['Soft palate and pharyngeal muscles (CN IX/X): the uvula, palatal elevators and constrictors.', 'Palatal deviation and dysphagia follow lower cranial nerve injury in skull-base surgery.', 'Dysphagia'],
    facial: ['Muscles of facial expression around the mouth, nose and cheek, supplied by CN VII.', 'House–Brackmann grading of facial function is standard after CPA surgery.', 'Facial weakness'],
    suprahyoid: ['Digastric and stylohyoid: suprahyoid muscles; the posterior digastric belly marks the facial nerve exit at the stylomastoid foramen.', '', '']
  };
  // Rhoton AL, Cranial Anatomy and Surgical Approaches: chapter and page of the one-volume PDF (facts paraphrased)
  var REF = {"cn3": "Cavernous sinus, p. 936; Tentorial incisura, p. 1273", "cn4": "Cerebellum and fourth ventricle, p. 1011; Tentorial incisura, p. 1285", "cn5": "Cerebellopontine angle, p. 1175", "cn6": "Cavernous sinus, p. 937", "v1n": "Cavernous sinus, p. 935", "cn7": "Cerebellopontine angle, p. 1218", "cn8": "Cerebellopontine angle, p. 1218", "cn9": "Jugular foramen, p. 1556", "cn10": "Jugular foramen, p. 1556; CPA, p. 1249", "cn11": "Jugular foramen, p. 1556", "cn12": "Cerebellar arteries, p. 1043; Aneurysms, p. 464", "falx": "Cerebral veins, p. 488; Tentorial incisura, p. 1265", "tent": "Tentorial incisura, p. 1264", "sss": "Cerebral veins, pp. 488, 494", "straight": "Cerebral veins, p. 494", "tsinus": "Cerebral veins, p. 494; CPA, p. 1185", "ssinus": "Cerebellopontine angle, pp. 1185, 1212", "sps": "Posterior fossa veins, p. 1139", "galen": "Tentorial incisura, p. 1290", "icv": "Cerebral veins, p. 534", "bvr": "Cerebral veins, pp. 546, 556", "aca": "Supratentorial arteries, p. 313", "basilar": "Supratentorial arteries, p. 372", "pca": "Supratentorial arteries, p. 372; Tentorial incisura, p. 1282", "sca": "Cerebellar arteries, pp. 1032–1034, 1054", "aica": "Cerebellar arteries, pp. 1064–1066", "pica": "Cerebellar arteries, p. 1083", "lv_temp": "Cerebrum, p. 200; Lateral ventricles, p. 625", "v4": "Cerebellum and fourth ventricle, pp. 1021–1024", "b_frontal": "Cerebrum, pp. 235–239", "b_parietal": "Cerebrum, pp. 232–239", "b_temporal": "Cerebellopontine angle, p. 1185", "b_occipital": "Foramen magnum, p. 1316; Far-lateral, p. 1413", "b_sphenoid": "Sellar region, pp. 840–844"};
  var EXTRA_OLD = { muscle: 'temporalis' };

  function info(base, groupSys) {
    var n = base.toLowerCase(), i0 = 0;
    if (/arter/.test(n)) for (i0 = 0; i0 < MAP.length; i0++) if (MAP[i0][1] === 'ica') break;
    for (var i = i0; i < MAP.length; i++) if (MAP[i][0].test(n)) {
      var k = MAP[i][1];
      var r = NEW[k] || (typeof KB_OLD !== 'undefined' && KB_OLD[k]);
      if (r) return [r[0], r[1], r[2], REF[k] || ''];
    }
    return ['', '', '', ''];
  }

  // Approaches. Entry, target and checks come from tools/plan_approaches.py; ref = Rhoton chapter and PDF page
  var APPROACHES = [
    { id: 'kocher', name: 'Kocher point EVD (right)', kind: 'burr', r: 6, ref: '', src: 'Entry point and depth are standard ventriculostomy teaching: Rhoton does not cover catheter placement. His topography is used for the target (foramen of Monro just behind the anterior commissure; Cerebrum, pp. 149, 242; Ventricles, p. 618).', indication: 'Acute hydrocephalus, ICP monitoring, intraventricular haemorrhage.', position: 'Supine, head neutral and 30° up. Entry 1 cm in front of the coronal suture in the mid-pupillary line (about 11 cm behind the nasion, 2.5–3 cm off midline).', steps: ['Mark Kocher point, 2.5–3 cm off midline to stay clear of the superior sagittal sinus and its lacunae.', 'Twist-drill or burr hole; open the dura.', 'Pass perpendicular to the skull, aiming at the medial canthus (coronal) and the ear canal (sagittal). With small ventricles aim more medially or use navigation.', 'Stop at CSF return. Keep the tip at or above the foramen of Monro, no deeper than about 7 cm.', 'Tunnel and secure the catheter.'], risk: ['caudate nucleus', 'fornix', 'internal cerebral vein', 'septum pellucidum'], pearl: 'Too lateral ends in the caudate or capsule; too medial crosses the septum.' },
    { id: 'frazier', name: 'Frazier point EVD (right parieto-occipital)', kind: 'burr', r: 6, ref: '', src: 'Standard ventriculostomy teaching, not from Rhoton. The inion position it is measured from is Rhoton’s (about 1 cm below the torcula; p. 1316).', indication: 'Posterior ventricular access and shunts when the frontal route is unavailable.', position: 'Lateral or prone. Entry 6–7 cm above the inion and 3–4 cm from the midline.', steps: ['Burr hole at Frazier point.', 'Aim at the middle of the forehead, roughly parallel to the skull base.', 'The catheter crosses the parietal lobe into the atrium and is passed forward so the tip lies in the frontal horn.'], risk: ['pulvinar', 'transverse sinus', 'caudate nucleus'], pearl: 'The optic radiation runs in the lateral wall of the atrium: a homonymous field cut is the classic complication.' },
    { id: 'transcallosal', name: 'Interhemispheric transcallosal (right)', kind: 'crani', r: 18, ref: 'Lateral and third ventricles, pp. 666–668', indication: 'Third-ventricle and lateral-ventricle tumours, colloid cyst.', position: 'Supine, head raised 20–30°.', steps: ['Bone flap two-thirds in front of and one-third behind the coronal suture, reaching or crossing the superior sagittal sinus.', 'Open the dura toward the sinus; spare the bridging veins.', 'Separate the hemisphere from the falx and find both pericallosal arteries.', 'Open the callosum for about 2 cm between the arteries, above the foramen of Monro.', 'Tell which ventricle you are in: the thalamostriate vein lies lateral to the choroid plexus.', 'For the third ventricle, open the choroidal fissure rather than cutting the fornix.'], risk: ['superior sagittal sinus', 'pericallosal', 'fornix', 'internal cerebral vein', 'caudate nucleus'], pearl: 'Just lateral to the foramen of Monro, the internal capsule (genu) reaches the ventricle wall: avoid retraction there.' },
    { id: 'pterional', name: 'Pterional (right frontotemporal)', kind: 'crani', r: 24, ref: 'Aneurysms, pp. 408, 452–455; Cerebrum, pp. 235–239', indication: 'Anterior-circulation and upper basilar aneurysms, sellar and parasellar tumours, sphenoid-ridge meningiomas.', position: 'Supine, head turned about 30° to the other side and tilted slightly back.', steps: ['Scalp incision from the zygoma in front of the ear to near the midline, behind the hairline.', 'Reflect the temporalis; first burr hole at the keyhole, just above the frontozygomatic point.', 'Frontotemporal flap centred at or just below the pterion.', 'Remove the sphenoid ridge and thin the orbital roof and lateral wall.', 'Open the Sylvian fissure and basal cisterns; follow the carotid to its bifurcation.', 'Work through the windows beside the optic nerve and carotid.'], risk: ['middle cerebral', 'internal carotid', 'optic nerve', 'anterolateral central', 'posterior communicating', 'anterior choroidal', 'oculomotor nerve'], pearl: 'The pterion is about 3 cm behind the frontozygomatic point on the Sylvian line. That rule lands within 7 mm of the skull sutures here.' },
    { id: 'retrosigmoid', name: 'Retrosigmoid (left)', kind: 'crani', r: 14, ref: 'Cerebellopontine angle, pp. 1185, 1192, 1212, 1237', indication: 'Vestibular schwannoma, CPA meningioma, microvascular decompression.', position: 'Three-quarter prone or lateral, mastoid highest.', steps: ['Vertical incision behind the ear crossing the asterion.', 'Burr hole below the asterion, then widen to the lower edge of the transverse sinus and the back edge of the sigmoid sinus.', 'Open the cisterna magna early so the cerebellum relaxes.', 'Upper nerves: V with the SCA. Middle: VI, VII, VIII with AICA. Lower: IX–XII with PICA.', 'For trigeminal neuralgia work behind the upper sigmoid sinus; for hemifacial spasm, behind its lower half.'], risk: ['transverse sinus', 'sigmoid sinus', 'facial nerve', 'vestibulocochlear nerve', 'trigeminal nerve', 'anterior inferior cerebellar'], pearl: 'The facial nerve joins the brainstem 1–2 mm in front of VIII and 2–3 mm above IX: find it there when tumour hides it.' },
    { id: 'suboccipital', name: 'Midline suboccipital (telovelar)', kind: 'crani', r: 18, ref: 'Cerebellum and fourth ventricle, pp. 1021–1024', indication: 'Fourth-ventricle tumours, cerebellar lesions, Chiari decompression.', position: 'Prone or three-quarter prone, neck flexed.', steps: ['Midline incision and suboccipital craniectomy to the foramen magnum; remove the back of C1 if the tonsils are low.', 'Open the dura and the cisterna magna.', 'Lift the tonsil and open the cerebellomedullary fissure.', 'Open the tela choroidea: this alone usually exposes the floor.', 'Add the inferior medullary velum to reach the fastigium and upper roof.'], risk: ['posterior inferior cerebellar', 'dentate', 'medulla', 'vertebral artery', 'vagus nerve'], pearl: 'The dentate nucleus lies just above the upper pole of the tonsil. Protect it, and the vermis, by staying in the cleft.' },
    { id: 'endonasal', name: 'Endonasal transsphenoidal', kind: 'corridor', r: 7, ref: 'Sellar region, pp. 840–844, 888–892', indication: 'Pituitary adenomas, Rathke cleft cysts, selected clival and suprasellar lesions.', position: 'Supine, head slightly extended.', steps: ['Pass through one nostril between the septum and the conchae to the face of the sphenoid.', 'Use the septum–sphenoid junction as the midline guide; the ostia mark the upper limit.', 'Open the anterior sinus wall 1–1.5 cm and clear the septa, which are often off midline.', 'Identify the sella, the carotid prominences and the optic canals.', 'Open the sellar wall and dura; remove the tumour; repair any CSF leak.'], risk: ['internal carotid', 'optic chiasm', 'optic nerve', 'abducens nerve', 'infundibulum'], pearl: 'Sinus septa often lead to a carotid canal, not the midline. The bone over the sella can be only 0.1–0.7 mm thick.' },
    { id: 'stn', name: 'STN deep brain stimulation (left)', kind: 'burr', r: 6, ref: '', src: 'Stereotactic coordinates are standard DBS practice, not from Rhoton.', indication: 'Parkinson disease with motor fluctuations and dyskinesia.', position: 'Supine in a frame or frameless system; awake or asleep with imaging confirmation.', steps: ['Plan on MRI: target about 12 mm lateral, 2–3 mm behind and 4 mm below the mid-commissural point, adjusted to the visible STN.', 'Choose an entry anterior to the coronal suture avoiding sulci, vessels and the ventricle.', 'Microelectrode recording: thalamus, zona incerta, then the high-frequency STN signal.', 'Test stimulation for benefit and side effects; implant the lead.'], risk: ['lateral ventricle', 'caudate', 'thalamic', 'red nucleus'], pearl: 'Muscle contraction means too lateral (capsule); diplopia means too medial (CN III fibres).' },
    { id: 'gpi', name: 'GPi deep brain stimulation (right)', kind: 'burr', r: 6, ref: '', src: 'Stereotactic coordinates are standard DBS practice, not from Rhoton.', indication: 'Dystonia; Parkinson disease when cognition or mood make STN less suitable.', position: 'As for STN DBS.', steps: ['Target the posteroventral GPi: about 20 mm lateral, 2–3 mm in front of and 4–5 mm below the mid-commissural point.', 'The optic tract lies just below the target: test for visual phosphenes.', 'The internal capsule lies posteromedial: test for tetanic contraction.'], risk: ['optic tract', 'putamen'], pearl: 'Phosphenes mean too deep (optic tract); capsular contraction means too posterior or medial.' },
    { id: 'vim', name: 'Vim deep brain stimulation (left)', kind: 'burr', r: 6, ref: '', src: 'Stereotactic coordinates are standard DBS practice, not from Rhoton.', indication: 'Essential tremor, tremor-dominant disease.', position: 'As for STN DBS.', steps: ['Target about 14 mm lateral (or 11 mm from the third-ventricle wall), a quarter of the AC–PC distance in front of the PC, at the AC–PC plane.', 'Paraesthesia at low thresholds means too posterior (Vc / VPL).'], risk: ['ventral posterolateral', 'lateral ventricle'], pearl: 'Vim is invisible on routine MRI; tractography of the dentatorubrothalamic tract is increasingly used.' },
    { id: 'sah', name: 'Selective amygdalohippocampectomy (right, transcortical)', kind: 'crani', r: 14, ref: 'Temporal horn: Cerebrum, pp. 200, 246; Ventricles, p. 625', indication: 'Drug-resistant mesial temporal epilepsy with hippocampal sclerosis.', position: 'Supine, head turned to the other side, vertex slightly down.', steps: ['Temporal craniotomy; corticotomy in the middle temporal gyrus or the sulcus below it.', 'Enter the temporal horn. Its tip is about 2.5–3 cm behind the pole.', 'Find the hippocampus in the floor, the amygdala in front and the choroidal fissure medially.', 'Remove the amygdala, hippocampus and parahippocampal gyrus, staying lateral to the choroidal fissure and inside the pia.'], risk: ['posterior cerebral', 'anterior choroidal', 'basal vein', 'optic tract', 'oculomotor nerve'], pearl: 'The PCA, basal vein, CN III and the brainstem lie just beyond the medial pia.' },
    { id: 'sci', name: 'Supracerebellar infratentorial (pineal)', kind: 'crani', r: 14, ref: 'Ventricles, p. 696; Tentorial incisura, pp. 1304–1305', indication: 'Midline pineal-region tumours lying below the vein of Galen.', position: 'Three-quarter prone (some surgeons use sitting or prone), neck flexed.', steps: ['Craniectomy extending above the lower edge of the torcula and both transverse sinuses.', 'Open the dura and tilt the sinuses and tentorium up.', 'Pass over the top of the vermis; the midline route is steep, a paramedian one less so.', 'Open the arachnoid of the quadrigeminal cistern.', 'Find the vein of Galen and internal cerebral veins above the pineal and work below them.'], risk: ['straight sinus', 'transverse sinus', 'vein of galen', 'internal cerebral vein', 'superior cerebellar', 'colliculus', 'trochlear nerve'], pearl: 'Tumours that lie above the vein of Galen, or spread far to the side, need a different route.' }
  ];

  var QUIZ = [
    ['cortex', 'Gyri & lobes', function (s) { return s.sys === 'cortex'; }],
    ['deep', 'Deep brain', function (s) { return ['basal', 'thal', 'limbic', 'hypo', 'vent', 'tracts', 'brainstem'].indexOf(s.sys) >= 0; }],
    ['cereb', 'Cerebellum', function (s) { return s.sys === 'cereb'; }],
    ['head', 'Skull, vessels & nerves', function (s) { return ['bone', 'artery', 'vein', 'dura', 'nerve', 'eye', 'muscle'].indexOf(s.sys) >= 0; }],
    ['all', 'Everything', function () { return true; }]
  ];

  return { SYS: SYS, LAYERS: LAYERS, LOBE_TINT: LOBE_TINT, spl: spl, pretty: pretty, info: info, APPROACHES: APPROACHES, QUIZ: QUIZ };
})();
