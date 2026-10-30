# Section-number single-source shots (9999997)

Mutations applied in-memory only (no book write): hide template 1.5 + 1.6, add a custom L2 under §1, delete that custom.

## FB (`fb-9999997-surfaces.html`)

| Surface | Warranty shown |
|---------|----------------|
| Header bar | **1.5 Warranty and Limitations** |
| TOC | **1.5 Warranty and Limitations** |
| Nav / xref | **1.5 Warranty and Limitations** |
| Print | **1.5 Warranty and Limitations** |

Match: YES. Baked template `1.7` never appears.

## TRT / plh-goby (`trt-9999997-surfaces.html`)

| Surface | Warranty shown |
|---------|----------------|
| Header bar | **1.5 Warranty and Limitations** |
| TOC | **1.5 Warranty and Limitations** |
| Nav / xref | **1.5 Warranty and Limitations** |
| Print | (no Warranty parent heading in WET print body for this fixture; header/TOC/nav still densify to 1.5) |

Root fix: `displaySubGroupLabel` in `src/lib/om-subgroup-label.ts`; OmBuilderCanvas gray bars use it. TOC/print numbering untouched (freeze 31/31).

