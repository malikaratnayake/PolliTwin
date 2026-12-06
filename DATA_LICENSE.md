# Data licence and attribution

The files in `data/` and `app/data/` are derived from the published **AGRICAM Blueberry Pollinator Monitoring Dataset**
(Ratnayake et al., Monash University, version 1, <https://doi.org/10.26180/35233936>), which is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
These derived files are shared under the same licence.

**Changes made** to the original data: station visits were integrated into one observation table, microclimate
readings were linked to clips using the dataset's own rule, observations were grouped into traversals,
trajectories were thinned to 15 points/s and rounded, and station positions were re-expressed as tunnel-local
(relative) coordinates. See `docs/pollination_observation.md` and `pipeline/README.md`.

No geographic (latitude/longitude) coordinates are included. Please cite the original dataset when using these files:

> M. N. Ratnayake, A. N. Toosi, J. Cook, R. Rader and A. Dorin (2026). AGRICAM Blueberry Pollinator Monitoring Dataset. Monash University. Dataset. https://doi.org/10.26180/35233936.v1
