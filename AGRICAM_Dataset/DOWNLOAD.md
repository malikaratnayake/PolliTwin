# AGRICAM dataset (download separately)

This folder is a placeholder for the published **AGRICAM Blueberry Pollinator Monitoring Dataset** (version 1,
CC BY 4.0). The dataset is not distributed with PolliTwin, and everything in this folder except this file
is git-ignored.

You do **not** need the dataset to run the prototype: the derived files it uses are committed in
`app/data/` and `data/`. You need it only to rebuild those files with the pipeline.

## Download

- Dataset: **AGRICAM Blueberry Pollinator Monitoring Dataset**, version 1, Monash University.
  <https://doi.org/10.26180/35233936>
- Preprint describing the data: M. N. Ratnayake, A. N. Toosi, J. Cook, R. Rader and A. Dorin,
  "AGRICAM: A Track-Mounted Crop Pollination Monitoring Robot", arXiv:2608.29237, 2026.
  <https://doi.org/10.48550/arXiv.2608.29237>

From the dataset page, download `tables.zip`, `source.zip`, `README.txt` and `SHA256SUMS.txt`. `code.zip`
and `LICENCE.txt` are optional. Check the downloads, then unpack the two archives into this folder:

```bash
cd AGRICAM_Dataset
shasum -a 256 -c SHA256SUMS.txt --ignore-missing   # on Linux: sha256sum -c ... --ignore-missing
unzip tables.zip
unzip source.zip
```

The result should look like this:

```text
AGRICAM_Dataset/
  DOWNLOAD.md                 this file (tracked)
  README.txt                  dataset documentation
  tables/                     monitoring_points.csv, station_positions.csv, video_locations.csv,
                              insect_tracks.csv, flower_visits.csv, flower_detections.csv,
                              flower_coverage.csv, station_timing.csv, ...
  source/microclimate/        Row_A_microclimate.csv, Row_B_microclimate.csv
  source/...                  (other source files; not read by the pipeline)
```

To keep the dataset somewhere else, pass `--dataset PATH` to the pipeline scripts, or set
`AGRICAM_DATASET=PATH`.

## Rebuild the prototype data

From the repository root:

```bash
python3 -m pip install -r requirements.txt
npm run data          # or run the scripts in pipeline/ one by one (see pipeline/README.md)
git status            # with dataset version 1, the rebuilt files are identical to the committed ones
```

Please cite the dataset and its preprint whenever you use data derived from it (see `DATA_LICENSE.md`):

> M. N. Ratnayake, A. N. Toosi, J. Cook, R. Rader and A. Dorin (2026). AGRICAM Blueberry Pollinator Monitoring Dataset. Monash University. Dataset. https://doi.org/10.26180/35233936.v1
