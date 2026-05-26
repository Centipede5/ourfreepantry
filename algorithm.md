# Donation Ranking Algorithm

The donation ranking logic lives in `src/services/demandMatching.ts`.

Donation spots are ranked by a route value in miles:

```ts
rankValue = x_p + d_u * f_p
```

Where:

- `x_p` is the current distance from the user to pantry `p`, in miles.
- `d_u` is the additional distance the user is willing to travel to fill an empty pantry.
- `f_p` is the pantry fullness estimate normalized from `fullnessPercent` into `0..1`.

Lower values rank higher. An empty pantry has `f_p = 0`, so it receives no fullness penalty. A full pantry has `f_p = 1`, so it is penalized by the user's full `d_u` value.

Signed-in users can set `d_u` on the Account screen. Guests and users without a saved value use the default:

```ts
d_u = 1 mile
```

## Donation Badges

The first ranked result is labeled `best donation spot`.

The nearest pantry by raw distance is labeled `closest to you` only when it is different from the best donation spot.

## Demand Labels

When a donor scans food on the Donate Food screen, the image analysis still returns food categories, item names, and confidence scores. These are used for explanatory labels on each donation card, but they do not control the final rank order.

For each donated category:

```ts
categoryScore = categoryDemand + keywordBoost - saturationPenalty
```

Then category scores are weighted by the model's confidence for each detected category:

```ts
specificDemandScore =
  sum(categoryScore * confidence) / sum(confidence)
```

The result is rounded and displayed as a match explanation.

### Category Demand

Each pantry can have a named demand profile with category scores such as:

```ts
Canned Goods: 66
Grains: 62
Protein: 70
Produce: 58
Snacks: 50
```

If a pantry does not have a named demand profile, it uses the default profile. Unknown categories default to `58`.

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

The explanatory demand score is reduced when a pantry already has recorded inventory in the donated category:

```ts
saturationPenalty = currentInventoryCount * 2.25
```

The penalty is capped at `18`.
