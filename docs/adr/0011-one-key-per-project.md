# One key per project, not per kit

Melodic kits no longer have their own key and scale. The project has one key (`Project.key`), and every melodic kit's chord and note pads are built from it, so the two grids can never play in clashing keys. The picker sits in the Project panel (Space o). Choosing a key there is a setup action and re-renders the pads at once. The live chord/key gesture still transposes every melodic voice together and lands on the next bar (ADR 0006).

Old projects stored `tonic`/`scale` on each melodic kit. On load, the project takes the first melodic kit's key, or C aeolian if there isn't one. The old kit fields stay readable but are ignored after that. The cost: a project that deliberately used two different keys collapses to one. For someone without music theory, that's the point.
