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
<dl>
<dt>Béton armé, section circulaire</dt><dd>La loi moment-courbure est calculée par bandes pour le N de chaque cas. Béton : parabole de pente initiale Ec = 3000 √f′c + 6900 MPa jusqu’à 0,85 f′c, puis −15 % à 0,0038, rupture à 0,0035. Acier : élastoplastique, Es = 200 GPa, barres réparties sur leur cercle. Fissuration à 0,4 √f′c. Entre les fissures, la courbure est la moyenne pondérée de l’EN 1992-1-1, 7.4.3, pour une charge de courte durée.</dd>
<dt>Mr du béton armé</dt><dd>Plus grand moment de la même section avec φc f′c et φs fy, pour le N du cas. Si N dépasse 0,8 de la résistance axiale, Mr = 0.</dd>
<dt>Profilé HP</dt><dd>EI élastique constant, congés compris. Mr = S (φ Fy − |N|/A), début de plastification. Le voilement local n’est pas vérifié.</dd>
<dt>Autres sections</dt><dd>EI constant, défini par tronçons, ou loi moment-courbure saisie pour un N donné. Aucune résistance n’est calculée.</dd>
</dl>
<p>Les coefficients φ sont ceux saisis. L’effort tranchant, les armatures minimales et les autres exigences d’une norme ne sont pas vérifiés.</p>
<h3>Groupe de pieux</h3>
<p>p est multiplié par 0,80, 0,40 et 0,30 pour la 1re, la 2e et les autres rangées à un entraxe de 3 D, et par 1,00, 0,85 et 0,70 à 5 D (AASHTO LRFD, table 10.7.2.4-1), avec interpolation. La moyenne du groupe suppose le même déplacement pour toutes les rangées. La semelle n’est pas modélisée.</p>
<h3>Mouvement du sol</h3>
<p>Les ressorts réagissent au déplacement relatif y − u. Le profil u est statique : aucun effet dynamique ni liquéfaction.</p>
<h3>Contrôles</h3>
<p>Chaque cas est aussi résolu avec deux fois plus d’éléments. L’écart affiché est le plus grand sur y et θ en tête, |M| et |V| maximaux. Il mesure la précision numérique, pas la justesse du modèle de sol.</p>
<p>Un avertissement s’affiche quand le moment dépasse Mr, quand un béton supposé non fissuré le serait (traction au-delà de 0,4 √f′c), quand le pieu se déplace de plus de 10 % de D dans le sol, quand la pointe bouge de plus de 5 % du déplacement maximal, ou quand le sol est à 95 % de sa résistance sur plus de 20 % de la fiche. Ces seuils sont des repères, pas des limites de norme.</p>
<h3>Hors du domaine</h3>
<p>Interaction de groupe au-delà des multiplicateurs de p, chargement cyclique, calcul sismique, capacité axiale. Les lois p-y viennent surtout d’essais sur des pieux de 0,3 à 1,2 m de diamètre : les grands diamètres demandent une justification propre.</p>`,`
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
<dl>
<dt>Reinforced concrete, round section</dt><dd>The moment-curvature law is computed by strips for the N of each case. Concrete: parabola with initial slope Ec = 3000 √f′c + 6900 MPa up to 0.85 f′c, then −15 % at 0.0038, crushing at 0.0035. Steel: elastic-plastic, Es = 200 GPa, bars spread on their circle. Cracking at 0.4 √f′c. Between cracks, the curvature is the weighted average of EN 1992-1-1, 7.4.3, for a short-term load.</dd>
<dt>Mr of reinforced concrete</dt><dd>Largest moment of the same section with φc f′c and φs fy, for the N of the case. Above 0.8 of the axial resistance, Mr = 0.</dd>
<dt>HP shape</dt><dd>Constant elastic EI, fillets included. Mr = S (φ Fy − |N|/A), onset of yielding. Local buckling is not checked.</dd>
<dt>Other sections</dt><dd>Constant EI, by segments, or a moment-curvature law entered for a given N. No resistance is computed.</dd>
</dl>
<p>The φ factors are those entered. Shear, minimum reinforcement and the other requirements of a code are not checked.</p>
<h3>Pile group</h3>
<p>p is multiplied by 0.80, 0.40 and 0.30 for the 1st, 2nd and other rows at a spacing of 3 D, and by 1.00, 0.85 and 0.70 at 5 D (AASHTO LRFD, Table 10.7.2.4-1), with interpolation. The group average assumes the same displacement for all rows. The cap is not modelled.</p>
<h3>Soil movement</h3>
<p>The springs react to the relative displacement y − u. The profile u is static: no dynamic effect, no liquefaction.</p>
<h3>Checks</h3>
<p>Each case is also solved with twice as many elements. The difference shown is the largest one on head y and θ, maximum |M| and maximum |V|. It measures numerical accuracy, not how well the soil model fits the site.</p>
<p>A notice appears when the moment exceeds Mr, when a concrete taken as uncracked would crack (tension above 0.4 √f′c), when the pile moves more than 10 % of D through the soil, when the toe moves more than 5 % of the largest displacement, or when the soil is at 95 % of its resistance over more than 20 % of the embedded length. These thresholds are guides, not code limits.</p>
<h3>Out of scope</h3>
<p>Group interaction beyond the p-multipliers, cyclic loading, seismic analysis, axial capacity. The p-y laws come mostly from tests on piles 0.3 to 1.2 m in diameter: large diameters need their own justification.</p>`)+`
<h3>${L('Références','References')}</h3>
<ul class="references">
<li>Matlock, H. (1970). Correlations for design of laterally loaded piles in soft clay. OTC 1204.</li>
<li>Reese, L. C., Cox, W. R., Koop, F. D. (1974). Analysis of laterally loaded piles in sand. OTC 2080.</li>
<li>Reese, L. C., Welch, R. C. (1975). Lateral loading of deep foundations in stiff clay. J. Geotech. Eng. Div., ASCE, 101(7).</li>
<li>Georgiadis, M. (1983). Development of p-y curves for layered soils. Geotechnical Practice in Offshore Engineering, ASCE.</li>
<li>Reese, L. C. (1997). Analysis of laterally loaded piles in weak rock. J. Geotech. Geoenviron. Eng., ASCE, 123(11).</li>
<li>Jeanjean, P. et al. (2017). A framework for monotonic p-y curves for clays. 8th Int. Conf. Offshore Site Investigation and Geotechnics.</li>
<li>API RP 2GEO ; ISO 19901-4.</li>
<li>AASHTO LRFD Bridge Design Specifications, 10.7.2.4 ; EN 1992-1-1, 7.4.3.</li>
</ul>`;
  // Subscripts of the symbols.
  return text.replace(/\b([pySEkAB])(ur|u|rm|s)\b/g,'$1<sub>$2</sub>');
}
