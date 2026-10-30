# BODY-REBASELINE

Freeze body HTML: `bd0d9b0` (main, CP empty majors skipped via `alwaysShow = isCp ? false`) → shared always-emit for existing sections (CP branch removed; WSP phantom gaps no longer emit).

Allowed delta: **added empty fixed-section heading(s)** in the body (existing sections only).

Any residual that is not a pure empty-heading insert is **FLAGGED**.

- Raw HTML cases: 30
- Unchanged: 20
- Changed (ok pure adds): 8
- Flagged: 2

## Changed cases (ok — rebaselined)

### `cp-blank` — **ok**

- Added body `data-sec`: `['1']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('1', 'Section 1.0 Introduction')]`

```diff
+ <h2 id="om-sec-1" data-sec="1" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 1.0 Introduction</strong></h2>
```

### `cp-mnt` — **ok**

- Added body `data-sec`: `['4', '7', '7.1', '8']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('4', 'Section 4.0 COMPONENTS'), ('7', 'Section 7.0 Shop Assembly Procedures'), ('7.1', 'Section 7.1 Procedure 1: Locate, Prepare, and Seat E30475'), ('8', 'Section 8.0 Component Cut/Datasheets')]`

```diff
+ <h2 id="om-sec-4" data-sec="4" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 4.0 COMPONENTS</strong></h2>
+ <h2 id="om-sec-7" data-sec="7" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 7.0 Shop Assembly Procedures</strong></h2>
+ <h3 id="om-sec-7-1" data-sec="7.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 7.1 Procedure 1: Locate, Prepare, and Seat E30475</strong></h3>
+ <h2 id="om-sec-8" data-sec="8" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 8.0 Component Cut/Datasheets</strong></h2>
```

### `cp-vms-omm` — **ok**

- Added body `data-sec`: `['4', '7', '7.1', '8']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('4', 'Section 4.0 COMPONENTS'), ('7', 'Section 7.0 Shop Assembly Procedures'), ('7.1', 'Section 7.1 Procedure 1: Locate, Prepare, and Seat E30475'), ('8', 'Section 8.0 Component Cut/Datasheets')]`

```diff
+ <h2 id="om-sec-4" data-sec="4" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 4.0 COMPONENTS</strong></h2>
+ <h2 id="om-sec-7" data-sec="7" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 7.0 Shop Assembly Procedures</strong></h2>
+ <h3 id="om-sec-7-1" data-sec="7.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 7.1 Procedure 1: Locate, Prepare, and Seat E30475</strong></h3>
+ <h2 id="om-sec-8" data-sec="8" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 8.0 Component Cut/Datasheets</strong></h2>
```

### `pcn` — **ok**

- Added body `data-sec`: `['5', '5.1']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('5', 'Section 5.0 Troubleshooting'), ('5.1', 'Section 5.1 Trouble Shooting Guide')]`

```diff
+ <h2 id="om-sec-5" data-sec="5" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 5.0 Troubleshooting</strong></h2>
+ <h3 id="om-sec-5-1" data-sec="5.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 5.1 Trouble Shooting Guide</strong></h3>
```

### `pcn-template` — **ok**

- Added body `data-sec`: `['5', '6', '7', '8', '9', '10']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('5', 'Section 5.0 Description of Change'), ('6', 'Section 6.0 Reason for Change'), ('7', 'Section 7.0 Implementation Plan'), ('8', 'Section 8.0 Customer Impact'), ('9', 'Section 9.0 Special Tools Required'), ('10', 'Section 10.0 Additional Training Required')]`

```diff
+ <h2 id="om-sec-5" data-sec="5" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 5.0 Description of Change</strong></h2>
+ <h2 id="om-sec-6" data-sec="6" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 6.0 Reason for Change</strong></h2>
+ <h2 id="om-sec-7" data-sec="7" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 7.0 Implementation Plan</strong></h2>
+ <h2 id="om-sec-8" data-sec="8" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 8.0 Customer Impact</strong></h2>
+ <h2 id="om-sec-9" data-sec="9" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 9.0 Special Tools Required</strong></h2>
+ <h2 id="om-sec-10" data-sec="10" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 10.0 Additional Training Required</strong></h2>
```

### `wsp-cp` — **ok**

- Added body `data-sec`: `['1']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('1', 'Section 1.0 Introduction')]`

```diff
+ <h2 id="om-sec-1" data-sec="1" class="om-major-heading" style="color:#C41230;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#C41230;">Section 1.0 Introduction</strong></h2>
```

### `wsp-ps-blank` — **ok**

- Added body `data-sec`: `['4', '4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '11', '11.1', '11.2', '11.3', '11.4', '11.5', '11.6', '11.7', '12']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('4', 'Section 4.0 SKID AND PIPING'), ('4.1', 'Section 4.1 Skid *Aluminum Skid*'), ('4.2', 'Section 4.2 Skid'), ('4.3', 'Section 4.3 Fusion Bonded FDA Lined Piping'), ('4.4', 'Section 4.4 Coatings *Aluminum Skid*'), ('4.5', 'Section 4.5 Coatings'), ('4.6', 'Section 4.6 Transition Piping *Optional*'), ('4.7', 'Section 4.7 Piping Support'), ('11', 'Section 11.0 Fertigation'), ('11.1', 'Section 11.1 Fertigation Spool'), ('11.2', 'Section 11.2 Fittings, Hoses, and Conduit'), ('11.3', 'Section 11.3 Control and Power'), ('11.4', 'Section 11.4 Fertigation Tanks'), ('11.5', 'Section 11.5 Fertigation Pump and Motor'), ('11.6', 'Section 11.6 Valves, Tubing, and Fittings'), ('11.7', 'Section 11.7 Nutrient Mixing System'), ('12', 'Section 12.0 Warranty')]`

```diff
+ <h2 id="om-sec-4" data-sec="4" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 4.0 SKID AND PIPING</strong></h2>
+ <h3 id="om-sec-4-1" data-sec="4.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.1 Skid *Aluminum Skid*</strong></h3>
+ <h3 id="om-sec-4-2" data-sec="4.2" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.2 Skid</strong></h3>
+ <h3 id="om-sec-4-3" data-sec="4.3" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.3 Fusion Bonded FDA Lined Piping</strong></h3>
+ <h3 id="om-sec-4-4" data-sec="4.4" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.4 Coatings *Aluminum Skid*</strong></h3>
+ <h3 id="om-sec-4-5" data-sec="4.5" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.5 Coatings</strong></h3>
+ <h3 id="om-sec-4-6" data-sec="4.6" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.6 Transition Piping *Optional*</strong></h3>
+ <h3 id="om-sec-4-7" data-sec="4.7" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.7 Piping Support</strong></h3>
+ <h2 id="om-sec-11" data-sec="11" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 11.0 Fertigation</strong></h2>
+ <h3 id="om-sec-11-1" data-sec="11.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.1 Fertigation Spool</strong></h3>
+ <h3 id="om-sec-11-2" data-sec="11.2" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.2 Fittings, Hoses, and Conduit</strong></h3>
+ <h3 id="om-sec-11-3" data-sec="11.3" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.3 Control and Power</strong></h3>
+ <h3 id="om-sec-11-4" data-sec="11.4" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.4 Fertigation Tanks</strong></h3>
+ <h3 id="om-sec-11-5" data-sec="11.5" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.5 Fertigation Pump and Motor</strong></h3>
+ <h3 id="om-sec-11-6" data-sec="11.6" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.6 Valves, Tubing, and Fittings</strong></h3>
+ <h3 id="om-sec-11-7" data-sec="11.7" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.7 Nutrient Mixing System</strong></h3>
+ <h2 id="om-sec-12" data-sec="12" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 12.0 Warranty</strong></h2>
```

### `wsp-ps-endurance` — **ok**

- Added body `data-sec`: `['4', '4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '11', '11.1', '11.2', '11.3', '11.4', '11.5', '11.6', '11.7', '12']`
- Added TOC `data-toc-sec`: `[]`
- Added heading texts: `[('4', 'Section 4.0 SKID AND PIPING'), ('4.1', 'Section 4.1 Skid *Aluminum Skid*'), ('4.2', 'Section 4.2 Skid'), ('4.3', 'Section 4.3 Fusion Bonded FDA Lined Piping'), ('4.4', 'Section 4.4 Coatings *Aluminum Skid*'), ('4.5', 'Section 4.5 Coatings'), ('4.6', 'Section 4.6 Transition Piping *Optional*'), ('4.7', 'Section 4.7 Piping Support'), ('11', 'Section 11.0 Fertigation'), ('11.1', 'Section 11.1 Fertigation Spool'), ('11.2', 'Section 11.2 Fittings, Hoses, and Conduit'), ('11.3', 'Section 11.3 Control and Power'), ('11.4', 'Section 11.4 Fertigation Tanks'), ('11.5', 'Section 11.5 Fertigation Pump and Motor'), ('11.6', 'Section 11.6 Valves, Tubing, and Fittings'), ('11.7', 'Section 11.7 Nutrient Mixing System'), ('12', 'Section 12.0 Warranty')]`

```diff
+ <h2 id="om-sec-4" data-sec="4" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 4.0 SKID AND PIPING</strong></h2>
+ <h3 id="om-sec-4-1" data-sec="4.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.1 Skid *Aluminum Skid*</strong></h3>
+ <h3 id="om-sec-4-2" data-sec="4.2" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.2 Skid</strong></h3>
+ <h3 id="om-sec-4-3" data-sec="4.3" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.3 Fusion Bonded FDA Lined Piping</strong></h3>
+ <h3 id="om-sec-4-4" data-sec="4.4" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.4 Coatings *Aluminum Skid*</strong></h3>
+ <h3 id="om-sec-4-5" data-sec="4.5" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.5 Coatings</strong></h3>
+ <h3 id="om-sec-4-6" data-sec="4.6" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.6 Transition Piping *Optional*</strong></h3>
+ <h3 id="om-sec-4-7" data-sec="4.7" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 4.7 Piping Support</strong></h3>
+ <h2 id="om-sec-11" data-sec="11" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 11.0 Fertigation</strong></h2>
+ <h3 id="om-sec-11-1" data-sec="11.1" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.1 Fertigation Spool</strong></h3>
+ <h3 id="om-sec-11-2" data-sec="11.2" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.2 Fittings, Hoses, and Conduit</strong></h3>
+ <h3 id="om-sec-11-3" data-sec="11.3" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.3 Control and Power</strong></h3>
+ <h3 id="om-sec-11-4" data-sec="11.4" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.4 Fertigation Tanks</strong></h3>
+ <h3 id="om-sec-11-5" data-sec="11.5" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.5 Fertigation Pump and Motor</strong></h3>
+ <h3 id="om-sec-11-6" data-sec="11.6" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.6 Valves, Tubing, and Fittings</strong></h3>
+ <h3 id="om-sec-11-7" data-sec="11.7" class="om-sub-heading" style="color:#111111;font-weight:700;font-size:13px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#111111;">Section 11.7 Nutrient Mixing System</strong></h3>
+ <h2 id="om-sec-12" data-sec="12" class="om-major-heading" style="color:#00468B;font-weight:700;font-size:15px;line-height:1.25;margin:8px 0 2px 0;padding:0;"><strong style="color:#00468B;">Section 12.0 Warranty</strong></h2>
```

## Flagged cases (hashes updated so freeze matches VERT existing-only emit; not pure adds)

WSP TRT templates previously always-showed a **phantom** major 7 (no `sectionGroups` / no fixed `s7`) as "Section 7" beside densified Hardware also at 7. Shared path now skips non-existing phantoms so nav = print. Diff is **removed** phantom heading, not an empty-heading insert.

### `wsp-trt-blank` — **FLAGGED**

- Added body `data-sec`: `[]`
- Removed body `data-sec`: `[]` (phantom was duplicate `data-sec="7"`)
- Title at first `data-sec=7`: `[['7', '7.0 Section 7', '7.0 Hardware']]`
- Majors before L1: `['1.0 General', '1.1 Manufacturer', '1.2 Related Sections']…` → after drops phantom `Section 7.0 Section 7`; Hardware remains sole `7.0`.

```diff
- <h2 … data-sec="7" …><strong>Section 7.0 Section 7</strong></h2>
  <h2 … data-sec="7" …><strong>Section 7.0 Hardware</strong></h2>  (unchanged)
```

### `wsp-trt-default` — **FLAGGED**

- Added body `data-sec`: `[]`
- Removed body `data-sec`: `[]` (phantom was duplicate `data-sec="7"`)
- Title at first `data-sec=7`: `[['7', '7.0 Section 7', '7.0 Hardware']]`
- Majors before L1: `['1.0 General', '1.1 Manufacturer', '1.2 Related Sections']…` → after drops phantom `Section 7.0 Section 7`; Hardware remains sole `7.0`.

```diff
- <h2 … data-sec="7" …><strong>Section 7.0 Section 7</strong></h2>
  <h2 … data-sec="7" …><strong>Section 7.0 Hardware</strong></h2>  (unchanged)
```

## Unchanged

`eng-omm`, `fb-blank`, `fb-omm`, `ps-blank`, `ps-go-by`, `ps-housing-unit`, `ps-legacy-custom-mpc`, `ps-legacy-ftx-standard-turf-mpc`, `ps-mnt`, `ps-wtp`, `trt-blank`, `trt-mmf-filter-maint`, `trt-mnt`, `trt-plh-goby`, `trt-ro-preset`, `trt-ro-stock`, `unnumbered-wet-outline`, `wet-master-ro-preset`, `wet-master-stock`, `wsp-fb`
