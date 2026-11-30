# Research framing (pre-manuscript)

## Four complementary approaches

| Approach | Primary question | Strength |
|---|---|---|
| Pollination simulation / model | What *might* happen under a set of assumptions? | Scenario and "what-if" testing (bee density, crop layout, behaviour rules) |
| Monitoring plots / dashboards (e.g. AGRICAM's analyses) | What patterns exist in the monitoring data? | Quantitative comparison, statistics, distributions, trends |
| Camera / video observation | What happened within this field of view? | Fine-scale biological evidence, but little wider spatial context |
| **Immersive pollination twin (this work)** | What happened *here* in the production environment, what monitoring evidence supports it, and how has this location changed over time? | Connects observed pollination evidence to the physical place where the crop is managed |

**Value proposition.**
- Simulation tells us what might happen.
- Monitoring tells us what happened.
- Plots tell us what patterns exist in those observations.
- The twin connects what was observed to where it occurred in the managed production environment, and lets the biological evidence behind it be inspected in that spatial context.

These approaches are complementary; none replaces another.

## Research questions

- **Primary.** How can an immersive digital twin connect directly observed pollination activity to the
  protected-cropping environment in which it occurs, supporting spatial investigation from crop
  location to the underlying insect–flower interactions?
- **Secondary (design).** How should such a twin communicate the incomplete and asynchronous
  observations produced by mobile ecological monitoring?

## Contributions (maximum three)

1. **A pollination-observation state for protected-cropping twins.** Each AGRICAM station visit
   becomes an observation O(s,t) = {F, P, V, E}: detected flowers, pollinator trajectories, flower
   visits and environmental context at monitoring location *s* and time *t*. These observations
   populate the biological state of the monitored locations. Native resolution, coverage and timing
   are preserved; nothing is interpolated.
2. **A prototype immersive pollination twin** (WebXR; demonstrated on desktop), populated with real
   AGRICAM observations from a commercial blueberry polytunnel. It supports an investigative
   workflow: overview (*where*) → location (*what*) → camera-view evidence (*what supports it*) →
   the same location in other traversals (*does it persist*).
3. **Design implications** for immersive ecological twins. These cover the twin's role alongside
   simulation and conventional plots, and the need to show observation provenance (when, and how
   completely, a location was observed) inside a visually complete environment.

## End-user value

The motivating user is a grower, agronomist, pollination specialist or researcher who notices a
spatial difference in observed flower visitation. They want to know:
- where in the polytunnel it occurred;
- what was observed at that crop location;
- which insect–flower interactions produced the station-level count;
- whether similar activity was observed there in other traversals;
- how current the evidence is.

A commercial polytunnel is a bounded production environment, structured into rows and managed at
identifiable locations. The twin can therefore translate monitoring output from abstract station
numbers and plots ("station 30, 10.9 m") back into the physical frame in which the crop is
understood and managed.

This is the design hypothesis behind the prototype, not a validated benefit. The prototype
demonstrates the MONITOR → LOCATE → INVESTIGATE part of a longer workflow (… → DIAGNOSE → SIMULATE →
INTERVENE → MONITOR AGAIN). It does not diagnose pollination adequacy, which would need crop-outcome
and longitudinal data.

## Distinction from simulation

Pollination simulations and models answer counterfactual questions:
- What if bee density changes?
- What if the crop layout changes?
- What follows from particular behavioural assumptions?

Examples include greenhouse layout simulations of bee foraging and landscape-scale colony twins such
as BEEHAVE-based models. The prototype answers a complementary, empirical question: **what was
actually observed at this location, and on what evidence?** Its state comes only from real station
visits, not from model dynamics.

In a longer-term twin the two would connect. AGRICAM-type monitoring provides the observation layer,
the immersive twin the spatial investigation layer, and simulation the predictive and what-if layer
used before an intervention is tried and monitored again. No simulation is implemented here.

## Distinction from conventional plots and dashboards

Plots and dashboards remain the better tools for:
- quantitative comparison;
- statistical inference;
- temporal trends and correlations;
- comparing tunnels.

AGRICAM's analyses already provide these. The twin is aimed at different tasks:
- relating monitoring observations to the physical crop environment;
- locating a region of interest and inspecting the evidence behind a spatial observation;
- moving between environment, location and interaction scales;
- comparing repeated observations while staying at the same place;
- seeing monitoring coverage and provenance relative to the crop.

Whether immersion helps with these tasks more than a desktop view is a hypothesis for future evaluation.

## Prototype capability table

| User question | Prototype capability | Data supporting it | Current limitation |
|---|---|---|---|
| Where was flower visitation observed? | A 3D map of the row (held in hand in VR) with one tile per station, coloured by observed visits, and travel by tile; at full scale, one blue bead per observed visit above the track (grey = observed, none; none = not observed). Layer selector for bee tracks, flowers detected, temperature | `n_visits` per pollination observation; station positions (published dataset) | Station-level only; one side of one of three rows; schematic tunnel geometry; one tunnel-day shown at a time (four available: Tunnels A and B, 29–30 Jul) |
| What was observed at this location? | Select a station. The panel shows visits, bee tracks, flowers, temperature and RH, with location and time | Pollination observation record (counts, robot-sensor microclimate) | ~30 s clip per visit; honeybees only; visits are a proximity-based proxy (validated by AGRICAM on 20 clips) |
| What evidence underlies it? | Camera view (2D) in the panel: flower detections, trajectories, visit frames and attribution zones; click to play the 30 s clip (paths draw over time, flowers light up as visited) | `flower_detections`, `insect_tracks` (smoothed), derived visit events | Image plane only (no depth); no video frames; flower identity valid only within a clip |
| What was observed here at another time? | Keep the station selected and step traversals (‹ ›, `[` `]`). The panel's row shows visits at this station in each traversal | Observations of the same station across 11 traversals | Revisited roughly every 30–75 min; two monitoring days in the dataset; no trend inference |
| How current is this observation? | Provenance line ("Observed 13:15:14 · 31 min before the selected time"); older observations shown faded; unobserved stations have no bead | Clip timestamps; traversal segmentation | Reference time is the end of the selected traversal; nothing interpolated between visits or stations |

## Self-check

**Does the prototype tell the story?** Yes.
- **Overview:** visit beads differ between stations (`screenshots/1_overview_where.png`).
- **Selection:** clicking station 30 (`2_location_what`) opens the observation panel.
- **Evidence:** the panel shows the camera-view observation behind "3 flower visits" (`3_evidence`).
- **Time:** stepping the traversal while station 30 stays selected shows a different observation
  (`4_same_location_later`). The by-traversal row (– 0 0 1 2 3 2 0 0 0 –) shows the same location
  through the day.
- **Provenance:** a station the return pass skipped shows an older observation with its age
  (`5_provenance_older`).

**Is immersion doing something meaningful?** The intended role is to connect monitoring evidence to
the spatial frame in which the crop is understood and managed, and to let the user move from a
location of interest to the biological evidence behind it. This is a design rationale. The prototype
shows the interaction is possible with real data; it does not show that immersion improves it.

**Are we claiming more than we demonstrated?** The prototype demonstrates an interaction concept and
a working, immersive-capable twin populated with real observations. It does not demonstrate:
- improved decisions, spatial understanding or speed;
- diagnosis of pollination adequacy;
- effects on pollination or yield;
- superiority over desktop visualisation;
- operation on a headset.

These remain future work.

## Contribution statement (one paragraph)

Existing protected-cropping digital twins mainly represent crops, environmental conditions and
infrastructure, while digital representations of pollination are largely simulation- or
model-driven. We investigate a complementary role for digital twins: connecting directly observed
crop–pollinator interactions to the physical production environment in which pollination is
managed. Using published AGRICAM observations from commercial blueberry polytunnels, we develop a
prototype immersive pollination twin (WebXR, demonstrated on desktop). In it, users move from the
tunnel scale to a monitored crop location, inspect the flowers, honeybee trajectories and flower
visits observed there, and compare that location across repeated monitoring traversals. The
prototype provides a spatial interface for investigating where differences in observed pollination
activity occur and the monitoring evidence behind them, while preserving the coverage and timing of
the observations that populate the twin.
