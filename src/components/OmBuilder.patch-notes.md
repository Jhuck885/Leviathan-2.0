# TOC fix status

LiveTocPanel.tsx is on main.
OmBuilder must import LiveTocPanel, call deleteCustomAndResequence on custom delete,
and render LiveTocPanel under the template banner.

CustomSectionsBlock accepts optional onDeleteCustom (falls back to deleteAndRenumber).
