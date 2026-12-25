# Economy building reconstruction prompt

Reconstruct the economy building named `<slug>` as an editable 3D model for the colony in Remember Tomorrow. Use the original transparent map sprite and its 64 views as references. Inspect the still and frames 0, 8, 16, 24, 32, 40, 48 and 56 together. Check intermediate angles wherever equipment overlaps. Use the original artwork from before the reconstruction when assessing proportions.

Preserve the distinctive silhouette, footprint, tower placement, number of major parts, openings and negative space. Infer concealed details conservatively. Build actual geometry in Blender with separate named parts and collections. Make circular machinery smooth and keep deliberate polygonal armour facets. Give tanks, ducts, antennae and bridges plausible supports. Avoid coplanar faces and intersecting trim.

## Art direction

Imagine a Soviet colony on a distant planet, seen from roughly 200 m above the ground. Give it the civic grandeur of late Soviet Brutalism. Use structural depth and repetition to convey mass. Design broad precast concrete wings, deep reveals, monumental stairs, exposed service podiums, thick piers and cantilevered observation decks. Contrast small human-scale entrances, narrow rows of windows and rooftop plant with the large structural spans.

Use rain-streaked concrete, dull steel, bitumen, smoked glass and oxidized metal. Reserve muted red oxide, amber and cool white for functional details. Keep greenery subdued and avoid saturated toy-like finishes. Use self-contained procedural materials.

| Building | Defining features |
| --- | --- |
| Academy | Four connected wings forming a hollow square around a planted open courtyard, a monumental entrance and a cylindrical lecture hall on the rear wing |
| Agrarian | Four glazed pyramids with four trees apiece and a small grass-only pyramid above the annex |
| Extra | Four tapered processing vessels inside exposed braces around a central hall |
| Factory | Twin stepped industrial towers linked by a bridge, a workshop and three silos |
| Iron | Broad ochre furnace with a glowing open throat and an offset refinery |
| Laboratory | Tall glazed observatory, two low wings, rooftop instruments and lawns |
| Orbital | A city in orbit for 10,000 people, with two inhabited rings, fine residential windows, freight bays, a varied skyline and six trussed docks. No ground plane |
| Organic | Tall green synthesis column inside a segmented circular base with curved offices |
| Plutonium | Pale containment rings and a dark raised open core with green tanks |
| Riidium | Walled yard, striped separation tower, conduits and rows of horizontal pressure vessels |
| Spaceport | Three circular numbered pads, perimeter lights and a twin-aerial tower at the rear right in the map view |
| Transfer | Radially ribbed glass dome, central beacon, tanks and an attached terminal |

## Camera and output

Assemble the editable buildings in one `colony.blend` scene. Use a single level ground plane, a Sun and a fixed perspective camera. Place the ground buildings side by side in their original economy map slots. Put Orbital in the distance. Save all collections visible. Hide the ground and isolate each building in turn for transparent map renders. Crop the fixed view to each native UI slot. Keep the camera, lighting and building positions unchanged between stills.

Match the original still separately from the turntable. Compare its base corners, topmost point, horizontal offset and silhouette at the original UI size. Put the Sun behind and to the right of the map camera. Keep glass readable and limit blown highlights. Use a fixed world-space Sun during rotation so highlights travel over the surfaces.

Save the editable model, a transparent map PNG at four times the original width and height, and a transparent horizontal strip with the original cell dimensions in `public/ui/economy/buildings/`. Render 64 equally spaced views of a full revolution with one stable crop and no duplicate endpoint. Keep the established filenames and UI layout. Omit video output. Check transparency, clipping, rotation continuity and map orientation.
