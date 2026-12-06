# Photo evaluation set

`npm run eval` scores the AI photo reader on photos you put here. Use your own photos (or ones you
have the right to use), not scraped retailer images.

1. Add 15-20 bag photos (`.jpg`, `.png` or `.webp`). **Resize each to under ~400 KB**, which is what the
   app itself does before sending, so the same size limit applies.
2. Include variety: different colors and bag types, a close-up of hardware, a bag with the closure
   hidden, a dark/blurry photo, a photo with printed text, and a couple of non-bag photos.
3. Create `labels.json` next to them. For each file, list ONLY the attributes a person could clearly
   see. Leave out anything you can't tell from the photo. Size and style are never scored.

```json
{
  "tote1.jpg": { "category": "Tote", "color": "Black", "closure": "Zipper" },
  "blurry.jpg": { "color": "Brown" },
  "shoe.jpg": {}
}
```

Allowed attributes: `category`, `color`, `material`, `silhouette`, `hardware`, `closure`, using the
app's fixed vocabulary (see `src/lib/config.ts`). Photos you choose are your own gold labels; label them
before running the AI so the labels aren't influenced by its answers.

Don't commit photos you don't want public: this repo is public.
