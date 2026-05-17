# Donation Ranking Algorithm

The donation ranking logic lives in `src/services/demandMatching.ts`.

When a donor scans food on the Donate Food screen, the image analysis returns food categories, item names, and confidence scores. Those categories are converted into donation items, then every pantry is scored and sorted from highest score to lowest.

## Overall Score

When scanned donation items are available, each pantry receives this score:

```ts
overallScore =
  specificDemandScore * 0.55 +
  globalActivityScore * 0.25 +
  proximityScore * 0.20
```

The final value is rounded and displayed as the pantry match score.

## Specific Demand Score

`specificDemandScore` measures how well the scanned donation matches that pantry's current demand profile.

For each donated category:

```ts
categoryScore = categoryDemand + keywordBoost - saturationPenalty
```

Then category scores are weighted by the model's confidence for each detected category:

```ts
specificDemandScore =
  sum(categoryScore * confidence) / sum(confidence)
```

The result is rounded.

### Category Demand

Each pantry can have a named demand profile with category scores such as:

```ts
Canned Goods: 66
Grains: 62
Protein: 70
Produce: 58
Snacks: 50
```

If a pantry does not have a named demand profile, it uses the default profile:

```ts
globalActivityScore: 62
Canned Goods: 66
Grains: 62
Protein: 70
Produce: 58
Snacks: 50
```

Unknown categories default to `58`.

### Keyword Boosts

Item names can add demand boosts when they contain configured keywords. In the default profile:

```ts
beans: 8
rice: 7
pasta: 6
tuna: 10
peanut: 8
formula: 12
```

Keyword boosts are summed for matched words, then capped at `16` for a category.

### Saturation Penalty

The algorithm penalizes a pantry when it already has recorded inventory in the donated category:

```ts
saturationPenalty = currentInventoryCount * 2.25
```

The penalty is capped at `18`.

## Global Activity Score

`globalActivityScore` is a fixed score in each pantry's demand profile. It represents how active or generally useful that pantry is as a donation destination.

It also drives the label shown in the donation cards:

```ts
score >= 88 -> "Very active pantry"
score >= 74 -> "Active pantry"
otherwise   -> "Steady pantry"
```

## Proximity Score

`proximityScore` is based on distance from the user:

```ts
proximityScore = 100 - distanceKm * 10
```

The result is clamped between `20` and `100`, so far-away pantries are penalized but never drop below `20` from distance alone.

## Fallback Ranking

If there are no analyzed donation items, the algorithm falls back to a general ranking:

```ts
overallScore =
  globalActivityScore * 0.55 +
  proximityScore * 0.45
```

This mode does not use category matching.

## Marker Colors

Map marker color is based on the final `overallScore`:

```ts
score >= 82 -> green
score >= 68 -> orange
otherwise   -> gray
```

## Current Caveat

`fullnessPercent` is displayed on pantry cards and pantry pages, but it is not currently part of the donation ranking formula. The only inventory-related ranking input is the recorded item count for the donated category, used through the saturation penalty.
