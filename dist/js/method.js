"use strict";
// Method and assumptions, in the dialog and in the report.

const WARNING=()=>L('Valeurs préliminaires indicatives ; ne remplacent pas une conception détaillée.','Indicative preliminary values only; not a substitute for detailed design.');
function methodHtml(){
  const text=L(`
<h3>Modèle</h3>
<p>Un pieu vertical isolé, chargé latéralement, en statique. Poutre d’Euler-Bernoulli sur ressorts p-y non linéaires, résolue par éléments finis avec la méthode de Newton et des paliers de charge. La pointe est libre.</p>
<ul>
<li>La profondeur z part de la tête et descend. Les couches, la nappe et le mouvement du sol partent du terrain.</li>
<li>H et y sont positifs dans le même sens, θ = dy/dz. Un moment M positif en tête augmente le déplacement dû à H.</li>
<li>N est positif en compression et constant sur la hauteur. Ses effets du second ordre sont inclus.</li>
<li>Une tête à déplacement ou rotation imposés donne la réaction de la liaison.</li>
</ul>
<h3>Lois de sol</h3>
<dl>
<dt>Argile molle, Matlock (1970)</dt><dd>pu = min[(3 + σ′v/Su + J x/D) Su D ; 9 Su D], p = 0,5 pu (y/y₅₀)<sup>1/3</sup> jusqu’à 8 y₅₀, y₅₀ = 2,5 ε₅₀ D.</dd>
<dt>Argile raide sans eau libre, Reese et Welch (1975)</dt><dd>Même forme de pu avec J = 0,5 et Su moyen au-dessus de la profondeur, p = 0,5 pu (y/y₅₀)<sup>1/4</sup> jusqu’à 16 y₅₀.</dd>
<dt>Argile ISO 19901-4, Jeanjean et al. (2017)</dt><dd>Courbes normalisées selon Ip et OCR (interpolées entre 2, 4 et 10), à partir de Su en cisaillement simple (DSS), avec ou sans décollement.</dd>
<dt>Sable, API RP 2GEO</dt><dd>p = A pu tanh[k x y/(A pu)], A = 3 − 0,8 x/D ≥ 0,9.</dd>
<dt>Sable, Reese, Cox et Koop (1974)</dt><dd>Droite k x y, parabole, droite, puis plateau à 3D/80, avec les coefficients statiques As et Bs.</dd>
<dt>Roche faible, Reese (1997)</dt><dd>Branche élastique selon Erm, puis p = 0,5 pur (y/yrm)<sup>1/4</sup> jusqu’à pur, yrm = krm D.</dd>
<dt>Ressort linéaire et courbes saisies</dt><dd>p = K y, ou interpolation entre des courbes à plusieurs profondeurs.</dd>
</dl>
<p>σ′v est cumulée depuis le terrain, avec γ saturé − 9,81 kN/m³ sous la nappe. L’option de Georgiadis (1983) remplace la profondeur réelle par une profondeur équivalente à chaque interface.</p>
<h3>Structure</h3>
<p>EI est constant, défini par tronçons, ou remplacé par une loi moment-courbure saisie pour un N donné. QuickerPile ne calcule pas cette loi et ne vérifie pas la résistance de la section.</p>
<h3>Mouvement du sol</h3>
<p>Les ressorts réagissent au déplacement relatif y − u. Le profil u est statique : aucun effet dynamique ni liquéfaction.</p>
<h3>Contrôles</h3>
<p>Chaque cas est aussi résolu avec deux fois plus d’éléments. L’écart affiché est le plus grand sur y et θ en tête, |M| et |V| maximaux. Il mesure la précision numérique, pas la justesse du modèle de sol.</p>
<h3>Hors du domaine</h3>
<p>Effets de groupe (sauf par le multiplicateur de p), chargement cyclique, calcul sismique, capacité axiale. Les lois p-y viennent surtout d’essais sur des pieux de 0,3 à 1,2 m de diamètre : les grands diamètres demandent une justification propre.</p>`,`
<h3>Model</h3>
<p>A single vertical pile under static lateral load. Euler-Bernoulli beam on nonlinear p-y springs, solved by finite elements with Newton’s method and load steps. The toe is free.</p>
<ul>
<li>The depth z starts at the head and goes down. Layers, water table and soil movement start at the ground line.</li>
<li>H and y are positive in the same direction, θ = dy/dz. A positive head moment M adds to the displacement due to H.</li>
<li>N is positive in compression and constant along the pile. Its second-order effects are included.</li>
<li>A head with an imposed displacement or rotation gives the reaction of the restraint.</li>
</ul>
<h3>Soil laws</h3>
<dl>
<dt>Soft clay, Matlock (1970)</dt><dd>pu = min[(3 + σ′v/Su + J x/D) Su D ; 9 Su D], p = 0.5 pu (y/y₅₀)<sup>1/3</sup> up to 8 y₅₀, y₅₀ = 2.5 ε₅₀ D.</dd>
<dt>Stiff clay without free water, Reese and Welch (1975)</dt><dd>Same form of pu with J = 0.5 and the average Su above the depth, p = 0.5 pu (y/y₅₀)<sup>1/4</sup> up to 16 y₅₀.</dd>
<dt>ISO 19901-4 clay, Jeanjean et al. (2017)</dt><dd>Normalized curves by PI and OCR (interpolated between 2, 4 and 10), from the direct simple shear strength Su (DSS), with or without gapping.</dd>
<dt>Sand, API RP 2GEO</dt><dd>p = A pu tanh[k x y/(A pu)], A = 3 − 0.8 x/D ≥ 0.9.</dd>
<dt>Sand, Reese, Cox and Koop (1974)</dt><dd>Line k x y, parabola, line, then plateau at 3D/80, with the static coefficients As and Bs.</dd>
<dt>Weak rock, Reese (1997)</dt><dd>Elastic branch from Erm, then p = 0.5 pur (y/yrm)<sup>1/4</sup> up to pur, yrm = krm D.</dd>
<dt>Linear spring and user curves</dt><dd>p = K y, or interpolation between curves at several depths.</dd>
</dl>
<p>σ′v is summed from the ground line, with saturated γ − 9.81 kN/m³ below the water table. The Georgiadis (1983) option replaces the actual depth with an equivalent depth at each interface.</p>
<h3>Structure</h3>
<p>EI is constant, defined by segments, or replaced by a moment-curvature law entered for a given N. QuickerPile does not compute this law and does not check the resistance of the section.</p>
<h3>Soil movement</h3>
<p>The springs react to the relative displacement y − u. The profile u is static: no dynamic effect, no liquefaction.</p>
<h3>Checks</h3>
<p>Each case is also solved with twice as many elements. The difference shown is the largest one on head y and θ, maximum |M| and maximum |V|. It measures numerical accuracy, not how well the soil model fits the site.</p>
<h3>Out of scope</h3>
<p>Group effects (except through the p-multiplier), cyclic loading, seismic analysis, axial capacity. The p-y laws come mostly from tests on piles 0.3 to 1.2 m in diameter: large diameters need their own justification.</p>`)+`
<h3>${L('Références','References')}</h3>
<ul class="references">
<li>Matlock, H. (1970). Correlations for design of laterally loaded piles in soft clay. OTC 1204.</li>
<li>Reese, L. C., Cox, W. R., Koop, F. D. (1974). Analysis of laterally loaded piles in sand. OTC 2080.</li>
<li>Reese, L. C., Welch, R. C. (1975). Lateral loading of deep foundations in stiff clay. J. Geotech. Eng. Div., ASCE, 101(7).</li>
<li>Georgiadis, M. (1983). Development of p-y curves for layered soils. Geotechnical Practice in Offshore Engineering, ASCE.</li>
<li>Reese, L. C. (1997). Analysis of laterally loaded piles in weak rock. J. Geotech. Geoenviron. Eng., ASCE, 123(11).</li>
<li>Jeanjean, P. et al. (2017). A framework for monotonic p-y curves for clays. 8th Int. Conf. Offshore Site Investigation and Geotechnics.</li>
<li>API RP 2GEO ; ISO 19901-4.</li>
</ul>`;
  // Subscripts of the symbols.
  return text.replace(/\b([pySEkAB])(ur|u|rm|s)\b/g,'$1<sub>$2</sub>');
}
