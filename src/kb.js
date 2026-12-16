// Knowledge base: systems, names, colours, descriptions and surgical approaches.
var KB = (function () {
  // layer: peel depth at which the system disappears (0 skin … 5 deep)
  var SYS = [
    ['skin', 'Skin', 0, [224, 178, 152]],
    ['muscle', 'Muscles of head & neck', 1, [172, 72, 60]],
    ['bone', 'Skull & cervical spine', 2, [228, 219, 196]],
    ['eye', 'Eye & orbit', 2, [236, 231, 222]],
    ['dura', 'Dura (tentorium)', 2, [196, 178, 160]],
    ['cortex', 'Cerebral cortex', 3, [226, 176, 164]],
    ['cereb', 'Cerebellum', 3, [214, 160, 146]],
    ['brainstem', 'Brainstem', 3, [222, 196, 176]],
    ['nerve', 'Cranial nerves & visual pathway', 3, [240, 204, 96]],
    ['artery', 'Arteries', 4, [200, 46, 42]],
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
    aica: ['Anterior inferior cerebellar artery: from the lower basilar, loops near CN VII–VIII and supplies the anterior inferior cerebellum.', 'Its labyrinthine branch supplies the inner ear; injury causes sudden deafness.', ''],
    asa: ['Anterior spinal artery: formed from both vertebral arteries, runs down the anterior median fissure.', 'Supplies the anterior two-thirds of the cord and the medial medulla.', ''],
    cn4: ['Trochlear nerve (CN IV): the only nerve exiting the dorsal brainstem; it wraps around the midbrain to the superior oblique.', 'Long, thin course along the tentorial edge makes it vulnerable in tentorial and pineal surgery.', 'Vertical diplopia'],
    v1n: ['Ophthalmic division of the trigeminal nerve (V1) and its branches: frontal, supraorbital, supratrochlear, lacrimal and nasociliary.', 'Supraorbital nerve injury in a frontal craniotomy causes forehead numbness. The corneal reflex rides on the nasociliary nerve.', 'Forehead / corneal numbness'],
    ciliary: ['Ciliary ganglion: parasympathetic ganglion behind the globe relaying CN III fibres to the pupil and lens.', 'Explains why a compressive CN III palsy blows the pupil.', ''],
    b_frontal: ['Frontal bone: forehead, orbital roofs and the frontal sinus.', 'Opening the frontal sinus in a bifrontal craniotomy needs cranialisation to prevent CSF leak and mucocele.', ''],
    b_parietal: ['Parietal bones: paired bones forming the vault, meeting at the sagittal suture over the SSS.', 'Stay off the midline with burr holes: the SSS and bridging veins lie under the sagittal suture.', ''],
    b_temporal: ['Temporal bone: squama, mastoid and petrous parts, housing the middle and inner ear and the IAC.', 'The asterion and the mastoid emissary vein guide the retrosigmoid keyhole over the transverse–sigmoid junction.', ''],
    b_occipital: ['Occipital bone: forms the posterior fossa, foramen magnum and the grooves of the transverse sinuses.', 'The inion approximates the torcula; the superior nuchal line approximates the transverse sinus.', ''],
    b_sphenoid: ['Sphenoid bone: central skull-base bone with the sella turcica, wings, clinoid processes and the sphenoid sinus.', 'Drilling the lesser wing and anterior clinoid widens the pterional corridor to the ICA and optic nerve.', ''],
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
  var EXTRA_OLD = { muscle: 'temporalis' };

  function info(base, groupSys) {
    var n = base.toLowerCase(), i0 = 0;
    if (/arter/.test(n)) for (i0 = 0; i0 < MAP.length; i0++) if (MAP[i0][1] === 'ica') break;
    for (var i = i0; i < MAP.length; i++) if (MAP[i][0].test(n)) {
      var k = MAP[i][1];
      if (NEW[k]) return NEW[k];
      if (typeof KB_OLD !== 'undefined' && KB_OLD[k]) return KB_OLD[k];
    }
    return ['', '', ''];
  }

  // Approaches. target: {lab:'name', pick:'centroid|posterior|anterior|inferior|lateral|medial', near:'name', off:[x,y,z]}
  var APPROACHES = [
    { id: 'kocher', name: 'Kocher point EVD (right)', kind: 'burr', r: 6, 
      indication: 'Acute hydrocephalus, ICP monitoring, intraventricular haemorrhage.', position: 'Supine, head neutral and 30° up. Entry 1 cm in front of the coronal suture in the mid-pupillary line (about 11 cm behind the nasion, 2.5–3 cm off midline).',
      steps: ['Mark Kocher point, at least 3 cm lateral to the midline to stay off the SSS.', 'Twist-drill or burr hole, nick the dura.', 'Pass perpendicular to the skull, aiming at the ipsilateral medial canthus (coronal) and the tragus / ear canal (sagittal); with small ventricles aim slightly more medially or use navigation.', 'Stop at CSF return and advance only a little further; keep the tip at or above the foramen of Monro, no deeper than about 7 cm.', 'Tunnel and secure the catheter.'],
      risk: ['caudate nucleus', 'fornix', 'anterior thalamic', 'septum pellucidum'], pearl: 'Drift lateral and the catheter ends in the caudate; drift medial and it crosses the septum into the other ventricle.' },
    { id: 'frazier', name: 'Frazier point EVD (right parieto-occipital)', kind: 'burr', r: 6, 
      indication: 'Posterior ventricular access, shunts, when the frontal route is unavailable.', position: 'Lateral or prone. Entry 6 cm above the inion and 3–4 cm from the midline.',
      steps: ['Burr hole at Frazier point.', 'Aim toward the ipsilateral medial canthus (some aim at mid-forehead), parallel to the skull base.', 'The catheter crosses the parietal lobe into the atrium and is passed forward along the body so the tip lies in the frontal horn.'],
      risk: ['choroid', 'pulvinar'], pearl: 'The trigone is wide, but the optic radiation lies in its lateral wall: a homonymous field cut is the classic complication.' },
    { id: 'transcallosal', name: 'Interhemispheric transcallosal (right)', kind: 'crani', r: 18, 
      indication: 'Colloid cyst, third-ventricle and lateral-ventricle tumours.', position: 'Supine, head flexed, or lateral with the right side down to let gravity retract the hemisphere.',
      steps: ['Bicoronal or linear incision; craniotomy two-thirds in front of and one-third behind the coronal suture, crossing to the SSS edge.', 'Open dura based on the sinus, preserving bridging veins.', 'Retract the medial frontal lobe gently; identify the pericallosal arteries.', 'Callosotomy of 2 cm in the body; enter the lateral ventricle, find the foramen of Monro.', 'Widen via transchoroidal or subchoroidal routes if needed.'],
      risk: ['corpus callosum', 'pericallosal', 'callosomarginal', 'fornix', 'caudate'], pearl: 'Thalamostriate vein and choroid plexus lead to the foramen of Monro. Keep the callosotomy under 2.5 cm to avoid disconnection.' },
    { id: 'pterional', name: 'Pterional (right frontotemporal)', kind: 'crani', r: 24, 
      indication: 'Anterior circulation aneurysms, sellar and parasellar tumours, sphenoid-wing meningiomas.', position: 'Supine, head rotated 30° to the left, extended so the malar eminence is highest.',
      steps: ['Curvilinear incision behind the hairline; interfascial dissection of temporalis.', 'Frontotemporal craniotomy centred on the pterion; drill the sphenoid wing flat.', 'Open the Sylvian fissure from distal to proximal; release CSF from the basal cisterns.', 'Identify the optic nerve, ICA, and its bifurcation into ACA and MCA.'],
      risk: ['middle cerebral', 'internal carotid', 'optic nerve', 'anterolateral central', 'posterior communicating', 'anterior choroidal'], pearl: 'Opening the Sylvian fissure and draining CSF relaxes the brain far more than any retractor.' },
    { id: 'retrosigmoid', name: 'Retrosigmoid (left)', kind: 'crani', r: 14, 
      indication: 'Vestibular schwannoma, CPA meningioma, microvascular decompression.', position: 'Lateral or park-bench, head flexed and rotated; mastoid highest.',
      steps: ['Retroauricular incision; identify the asterion.', 'Craniotomy at the transverse–sigmoid junction; seal mastoid air cells.', 'Open the dura, release CSF from the cisterna magna to relax the cerebellum.', 'Expose the CPA: CN V above, VII–VIII in the middle, IX–XI below.'],
      risk: ['anterior inferior cerebellar', 'posterior inferior cerebellar', 'superior cerebellar', 'pons', 'cerebellar'], pearl: 'Drain CSF before retracting. The facial nerve usually runs anterior to a vestibular schwannoma.' },
    { id: 'suboccipital', name: 'Midline suboccipital (telovelar)', kind: 'crani', r: 18, 
      indication: 'Fourth-ventricle tumours (medulloblastoma, ependymoma), cerebellar lesions, Chiari decompression.', position: 'Prone or Concorde, neck flexed.',
      steps: ['Midline incision inion to C2, split the avascular raphe.', 'Suboccipital craniotomy, often with a C1 laminectomy.', 'Y-shaped dural opening; control the occipital sinus.', 'Open the cerebellomedullary fissure and the tela choroidea (telovelar) rather than splitting the vermis.'],
      risk: ['posterior inferior cerebellar', 'fastigial', 'medulla', 'dentate', 'vertebral artery'], pearl: 'The telovelar route avoids splitting the vermis and lowers the risk of cerebellar mutism.' },
    { id: 'endonasal', name: 'Endoscopic endonasal transsphenoidal', kind: 'corridor', r: 7, 
      indication: 'Pituitary adenomas, Rathke cleft cysts, selected craniopharyngiomas and clival lesions.', position: 'Supine, head slightly extended and turned toward the surgeon; neuronavigation.',
      steps: ['Lateralise the middle turbinates; raise a nasoseptal flap if a large repair is likely.', 'Wide sphenoidotomy; remove intersinus septa.', 'Identify the sellar floor, carotid prominences, optic–carotid recesses and the clival recess.', 'Open the sella; resect the tumour in a systematic order.', 'Multilayer repair if CSF leaks.'],
      risk: ['internal carotid', 'optic chiasm', 'optic nerve', 'infundibulum'], pearl: 'Midline is safe; the carotid prominences mark the lateral limit. Doppler before opening lateral to them.' },
    { id: 'stn', name: 'STN deep brain stimulation (left)', kind: 'burr', r: 6, 
      indication: 'Parkinson disease with motor fluctuations and dyskinesia.', position: 'Supine in a frame or frameless system; awake or asleep with imaging confirmation.',
      steps: ['Plan on MRI: target about 12 mm lateral, 2–3 mm behind and 4 mm below the mid-commissural point, adjusted to the visible STN.', 'Choose an entry anterior to the coronal suture avoiding sulci, vessels and the ventricle.', 'Microelectrode recording: thalamus, zona incerta, then the high-frequency STN signal.', 'Test stimulation for benefit and side effects; implant the lead.'],
      risk: ['ventricle', 'caudate', 'thalamus', 'internal capsule'], pearl: 'Capsular side effects (muscle contraction) mean the lead is too lateral; gaze deviation or diplopia mean medial (CN III fascicles).' },
    { id: 'gpi', name: 'GPi deep brain stimulation (right)', kind: 'burr', r: 6, 
      indication: 'Dystonia; Parkinson disease when cognition or mood make STN less suitable.', position: 'As for STN DBS.',
      steps: ['Target the posteroventral GPi: about 20 mm lateral, 2–3 mm in front of and 4–5 mm below the mid-commissural point.', 'The optic tract lies just below the target — test visual phosphenes.', 'The internal capsule lies posteromedial — test for tetanic contraction.'],
      risk: ['optic tract', 'internal capsule', 'putamen'], pearl: 'Phosphenes mean too deep (optic tract); capsular contraction means too posterior or medial.' },
    { id: 'vim', name: 'Vim deep brain stimulation (left)', kind: 'burr', r: 6, 
      indication: 'Essential tremor, tremor-dominant disease.', position: 'As for STN DBS.',
      steps: ['Target about 14 mm lateral (or 11 mm from the third-ventricle wall), a quarter of the AC–PC distance in front of the PC, at the AC–PC plane.', 'Paraesthesia at low thresholds means too posterior (Vc / VPL).'],
      risk: ['ventral posterolateral', 'internal capsule', 'lateral ventricle'], pearl: 'Vim is invisible on routine MRI — tractography of the dentatorubrothalamic tract is increasingly used.' },
    { id: 'sah', name: 'Selective amygdalohippocampectomy (right, transcortical)', kind: 'crani', r: 14, 
      indication: 'Drug-resistant mesial temporal lobe epilepsy with hippocampal sclerosis.', position: 'Supine, head turned 60°, vertex slightly down.',
      steps: ['Small temporal craniotomy; corticectomy in the middle temporal gyrus (or via the T2 sulcus).', 'Enter the temporal horn; identify the hippocampus and choroidal fissure.', 'Resect the amygdala, hippocampus and parahippocampal gyrus subpially, staying lateral to the choroidal fissure.'],
      risk: ['posterior cerebral', 'anterior choroidal', 'optic tract'], pearl: 'Stay above the tentorial edge pia: the PCA, CN III and brainstem lie just medial.' },
    { id: 'sci', name: 'Supracerebellar infratentorial (pineal)', kind: 'crani', r: 14, 
      indication: 'Pineal region tumours.', position: 'Sitting or Concorde, neck flexed.',
      steps: ['Midline suboccipital craniotomy exposing the transverse sinuses and torcula.', 'Divide bridging veins over the superior cerebellum; gravity lets the cerebellum fall away.', 'Open the arachnoid over the quadrigeminal cistern; identify the internal cerebral veins and vein of Galen above the tumour.'],
      risk: ['superior cerebellar', 'colliculus', 'posterior cerebral', 'thalamus'], pearl: 'The deep venous system usually sits above and around the tumour — work below it.' }
  ];

  var QUIZ = [
    ['cortex', 'Gyri & lobes', function (s) { return s.sys === 'cortex'; }],
    ['deep', 'Deep brain', function (s) { return ['basal', 'thal', 'limbic', 'hypo', 'vent', 'tracts', 'brainstem'].indexOf(s.sys) >= 0; }],
    ['cereb', 'Cerebellum', function (s) { return s.sys === 'cereb'; }],
    ['head', 'Skull, vessels & nerves', function (s) { return ['bone', 'artery', 'nerve', 'eye', 'muscle'].indexOf(s.sys) >= 0; }],
    ['all', 'Everything', function () { return true; }]
  ];

  return { SYS: SYS, LAYERS: LAYERS, LOBE_TINT: LOBE_TINT, spl: spl, pretty: pretty, info: info, APPROACHES: APPROACHES, QUIZ: QUIZ };
})();
