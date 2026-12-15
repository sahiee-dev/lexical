---
'lexical': patch
---

[fix] A read-only editor no longer shows a selection across a slot boundary that it copies only part of

When a selection started in the main content and was dragged into a slot of the root (or the other way round), a read-only editor kept the clamped selection in its own state, which is what a copy puts on the clipboard, while the browser went on showing the whole drag selected. The browser's selection is now moved to the clamped one, the way an editable editor can never show a selection across slots because each slot is an editing host of its own. Focus and scroll position are left alone.

Verify: in a read-only editor with a slot on the root, drag a selection from the main content into the slot, and the other way round. The selection stops at the edge of the frame it started in and Ctrl+C copies what is shown selected.
