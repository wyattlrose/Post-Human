# Weight

## User Experience Design

I want to visualize:

* The users weight changes over a lifetime, to feel fulfilled and motivated by progress as a whole.
* The users weight changes over a large but not lifelong period, to assess they've been doing the last 3 months, 6 months, or year.
* The "Current Effort": The users weight changes from a set starting point until now, to track how a cut or bulk cycle is going.

Visual design:

* The lifetime and long-term views (1 year, 6 months) should allow me to add "life events" to the chart
* Weight change over time should be relative to the users birthday, they are the yearly intervals
* The user should be able to define an upper and lower bound weight target, their ideal BMI range

## Technical Design

When an import commits weight, nutrition, sleep, blood pressure, or heart-rate changes, notify the renderer and reload only the affected chart's data. Coalesce
repeated notifications and avoid applying stale queries. Subscribe before the initial data load and unsubscribe when leaving the page. If new or removed data
changes the lifetime range, update all chart axes to keep the shared date range aligned.
Load each chart's data independently after subscribing to notifications, rendering it as soon as its
data is ready rather than waiting for unrelated charts. Show a per-chart loading state and report
load errors without preventing other charts from appearing. Heart rate waits for the initial sleep
data needed for classification, and is reclassified whenever sleep changes. Discard initial or
refresh queries superseded by notifications and clean up when leaving the page. Log main-process
retrieval durations and row counts, renderer query round trips, sleep and heart-rate processing, and
synchronous chart sorting, rendering, axes, series and callbacks. Identify the chart and render cause
without logging biometric values. Synchronous drawing timings do not include later browser painting.

## Layout

### Header

#### Time Range Settings
1. Time Range Segmented Control Button: A button with the following mutually exclusive options:

* Life Time Button: The complete span of time the user has input biometric data, the time range starts from the earliest inputted biometric data to today's
  date.
* Past Year Button: The time range to display is 364 days in the past up until today's date.
* Past 6 months button: The time range to display is 182 days in the past up until today's date.
* Past 3 months button: The time range to display is 91 days in the past up until today's date.
  Values: "L", "12M", "6M", "3M"

2. An "Effort" Dropdown: The user can select from all prior efforts and what will be displayed will be the start date of that inputted user effort until today's
   date or the next efforts start date if an effort exists that begins after the selected effort.

3. A "New Effort" button: This does not adjust the current selected date but merely triggers display of the Effort Editor.

### Effort Editor

When the user selects an effort view OR selects to create a new effort, they should be shown an additional row of buttons below the header that allows for
editing that efforts settings.

1. Dropdown - Effort type: All effort types should be listed with their text representations from EFFORT_TYPE.
2. Date Picker - Start Date: User selects the start date that the effort begins.
3. Text Input - Description: User can input the description of the effort.

### Weight Chart

Show markers for every displayed weight reading when fewer than 14 readings are in the selected
range; otherwise hide markers except for isolated readings and hover highlights.
Show a distinct dashed 28-day linear-regression trend, clipped to the visible date range. The fit
uses the same current 28-day weight window as TDEE, and is absent when the selected range does not
overlap that window or fewer than two distinct weight timestamps are available. It is not a
measurement and does not participate in point hover or the weight marker threshold.

Below the header, arrange the six charts in two equal-width columns and three rows. The left column
contains Weight, Nutrition, and Sleep; the right column contains Blood Pressure, Awake Heart Rate,
and Asleep Heart Rate. Use compact chart titles and no subtitles or chart descriptions.

Below the charts, show a Computed Values panel, initially containing a TDEE estimate and its data
coverage as specified in `tdee/_spec.md`. Recompute after weight or nutrition data loads or changes,
independently of the selected chart range. Show loading, unavailable, and data-load error states.
Also show the fitted 28-day weight slope as signed kg/week, using weight data independently of
nutrition and reporting its own loading, error, and insufficient-data states.
Show current BMI to one decimal place using the latest non-future weight (kg) and the saved height
(cm), independent of the chart date range and nutrition. Include the weight date and height, and
show loading, load-error, or insufficient-data states when the inputs are unavailable or invalid.
The panel is not shown on the Measurements page.

All charts use the same 56px minimum y-axis column width and shared right-side legend column so their plot areas and shared time axes align. Legends sit to the
right of plots, ordered vertically.

The right side of the Biometrics header provides a Show Titles checkbox (default on) and a chart-height slider (default 320px, minimum 160px, maximum 640px, in
40px steps). Persist both under `biometrics` as `showTitles` and `chartHeight`. Apply the same height to each chart, including the Weight chart's effort-label
row. When titles are hidden, remove their space and add enough top card padding for the upper y-axis label to have the same clearance as the chart's bottom
edge. Apply and save the slider on committed changes rather than every drag event; invalid stored heights fall back to the default. Restore the previous display
values and show an error if saving fails.

Place each chart and its title in a rounded, shadowed card with a dark background distinct from the page and no outline. The inner plot has square corners and
shares the card background. Place titles at the top left of their cards, with a 1rem gap above the chart and its legend so the top y-axis tick clears the title. Do not include units in
chart titles or add axis labels. Use a coherent per-chart palette; distinguish the solid Awake and Asleep heart-rate lines by color, using deeper blue for
Asleep.

Page, card, and tooltip backgrounds use a dark neutral monochrome palette. Chart series retain their distinct hues with consistently vibrant colors.

### Nutrition Chart

Below the weight chart, show a stacked bar chart of average daily calories from protein, fat, and carbohydrates, with a legend and a calorie (kcal) y-axis. It
follows the same selected date range and effort as the weight chart. Lifetime includes the earliest available weight or nutrition date.

Generate the calorie y-axis from 0 in fixed 500-kcal intervals, with y-axis padding enabled. Padding adds one 500-kcal tick interval above the generated range;
the minimum stays at 0.

For displayed ranges of at most 84 days, show each complete recorded calendar day as an individual
bar, without averaging days together. For longer ranges, each bar represents the interval between adjacent date ticks, including the final partial interval. Average the recorded days in that interval with all three
macronutrient values present; do not treat missing days or missing values as zero. Convert grams to calories using 4 kcal/g for protein and carbohydrates and 9
kcal/g for fat. The stack is the sum of these three averages, not the separately recorded energy value. Leave intervals with no complete recorded days empty.
Align date ticks with the other charts. Each bar occupies its actual local calendar day or
aggregated interval, including partial intervals, with a visible gap between neighboring bars.

### Sleep Chart

Show sleep intervals using the same selected date range and effort as the other charts.
Never average sleep intervals. Include sleep data when determining the lifetime range.

The vertical axis is local clock time from 12 PM on the preceding day at the top to 12 PM on the displayed date at the bottom, placing nighttime near the
center. Format tick labels as hours followed by AM or PM, without minutes or leading zeroes (for example, `3 AM`). A sleep day is this noon-to-noon window,
labeled by its ending calendar date. Split a record crossing noon at the boundary so its full range appears in the corresponding days.
When the selected range contains no sleep intervals, still show the fixed noon-to-noon y-axis,
the selected date ticks, the plot frame, and the legend for the current detail level.

#### Detail Levels
##### 112 days or Less
Display light (type 1), deep (type 2), REM (type 3), and manual (type 4) sleep as separate series. Use light, deep, and medium blue shades for light, deep, and
REM; manual uses a distinct shade similar to REM. Display awake (type 0) intervals separately as
"Time in Bed" in a distinct color. Keep every recorded stage as an individual bar, including repeated
stages on the same day, and show only one legend entry for each type.

##### Greater than 112 days
For ranges longer than 91 days, display light/deep/REM/manual sleep as one series of merged segments.
Merge overlapping intervals and intervals separated by less than 30 minutes, using their original
timestamps before splitting at local noon. A gap of exactly 30 minutes is not merged. Do not include
awake intervals. The 3M preset (91 days) retains the detailed view. Merging affects display only:
keep stored records unchanged and use original sleep intervals to classify heart rate.

### Blood Pressure Chart
Below sleep, show each systolic/diastolic pair in mmHg as two circles joined by a vertical line in a dumbbell chart. Use the same selected date range and
time-series behavior as the weight chart, and include blood pressure when determining the lifetime range. Generate the y-axis using a minimum tick interval of 5
mmHg and multiples thereof, without a maximum interval. Hover shows both values and the category; the legend identifies the categories.

Color each pair by these categories:

* Hypotension (blue): systolic < 90 or diastolic < 60.
* Healthy (green): systolic < 120 and diastolic < 80.
* Elevated (yellow): systolic 120–129 and diastolic < 80.
* Hypertension (orange): systolic 130–139 or diastolic 80–90.
* Hypertension 2 (red): systolic 140–180 or diastolic > 90.
* Hypertension Crisis (deep red): systolic > 180 or diastolic > 120.

If categories overlap, crisis takes precedence, followed by hypotension, hypertension 2, hypertension, elevated, then healthy.

### Awake Heart Rate Chart

Display only waking heart rate readings.
Classify each reading as Asleep if its timestamp is in a Light, Deep, REM, or Manual sleep interval; otherwise classify it as Awake.

#### Series
The first series will attempt to show as close to raw heart rate data as can be rendered.
* At 94 days and under, raw data
* At 94 to 365 days, hourly averages
* At over 365 days, daily average

The second series will be a contextual moving average:
* Under 28 days, do not have a moving average series
* For ranges over 28 through 94 days, use 1-day interval averages
* Over 94 through 365 days, use 3-day interval averages
* Over 365 days, use 7-day interval averages

##### Data Gaps
* The raw data series should not connect gaps in data if they are greater than 36 hours apart.
* The moving average series should not connect gaps in data if they are greater than 3x the computed interval apart.

#### Y-Axis
* The unit is beats per minute.
* The auto-sized interval used should be a multiple of 10.
* Draw in-range horizontal guides at 60, 80, and 100 bpm in semi-transparent colored lines that are green, yellow, and red respectively.

### Asleep Heart Rate Chart
Display only asleep heart rate readings.
Classify each reading as Asleep if its timestamp is in a Light, Deep, REM, or Manual sleep interval; otherwise classify it as Awake.
The sleep heart rate chart should have the same display logic defined for the awake heart rate chart unless defined otherwise.

#### Y-Axis
* Draw in-range horizontal guides at 40-60 bpm in semi-transparent colored lines that are green and yellow respectively.

## Component Details

### Weight Chart

### Y-Axis

* The minimum unit interval the Y-Axis should support is .1.
* There is no maximum unit interval to cap this at.
* Unit intervals scale in whole kilograms.
* The minimum weight range to support display of is 0KG.
* The maximum weight range to support display of is 700KG.
* Weight Format: '00.0', '00' if interval is whole number.
* Weight axis intervals are automatically sized in whole-number increments.

#### Current Effort Display In The Chart

When viewing any of the time range options, the start of current efforts should be marked on the chart.
Each effort is marked by a small downward triangle attached to its label's bottom border, using the root chart palette color shared with the border, glow, and
dropdown swatch:

* Cut: Coral red (`--chart-effort-cut-color`, `#FF7C5B`)
* Maintain: Yellow (`--chart-effort-maintain-color`, `#FFD034`)
* Bulk: Green (`--chart-effort-bulk-color`, `#72C674`)

Chart accents and neutral chart roles, including label and tooltip colors, are also derived from the root `--chart-*` palette in `global.css`.

Each effort's full description is displayed on the same horizontal line in a dedicated area above the plot, ideally centered over its start date. Use 12px
medium-weight, softly bright text with 6px horizontal padding in a 26px label row. Shift labels left as needed to avoid the plot's right edge and neighboring
labels. If this would push the first label within 5px of the left edge, shift it right to retain that inset and push its neighbors right as needed. Adjacent
labels retain a small visible gap. If all labels cannot fit within the plot at their natural widths, preserve the full descriptions and gap even though they
extend beyond the right edge. Each label has a colored bottom border aligned with the plot's upper edge. Position its triangle at the start date where possible,
clamping it to the label when labels have shifted.

Mirror each label's colored bottom border and triangle at the same horizontal position and width on the top edge of every other chart, without duplicating its
text. Show these indicators even on empty charts. Clicking an indicator selects the effort.

Only one chart item is highlighted at a time. When the user mouses over an effort's description, its triangle gains a
matching faint glow, the description text brightens over a very faint neutral background, and the data-point highlight and tooltip are hidden. Moving away from
the effort allows normal data-point hover to resume.

Clicking an effort description or its triangle with the primary mouse button should select that effort, just like selecting it from the Effort dropdown. The
chart
should immediately show the selected effort's date range, and the dropdown and effort editor should reflect the selection.

#### Interaction

* When mousing over the chart, the plot point nearest to the mouse (taking into consideration only the mouses position along the x-axis) should be highlighted
  and the weight and exact date value associated with that plot point should be displayed above.
* The date text in the tooltip should be darker than the weight text. Center the text in the tooltip, use a subtle translucent white outline and dark shadow,
  and use doubled padding with a 6px gap between the date and weight rows.

## Database Design

These tables are described here for feature context. The authoritative table structures and declarations are in `src/main_process/features/database/db.ts`.

### Heart Rate and Sources

Store instantaneous heart-rate readings from all contributing devices in one `BIOMETRIC_HEART_RATE` table. Each reading is a value in beats per minute at a
particular Unix timestamp in seconds; do not store sleep-session averages or other aggregate values as instantaneous readings.

| Column | Data Type           | Description                                                               |
|--------|---------------------|---------------------------------------------------------------------------|
| DATE   | INTEGER PRIMARY KEY | Measurement time in Unix seconds; only one reading is retained per second |
| RATE   | REAL NOT NULL       | Heart rate in beats per minute                                            |
| SOURCE | INTEGER NOT NULL    | Foreign key to `BIOMETRIC_SOURCE`                                         |

| `BIOMETRIC_SOURCE` column | Data Type           | Description                                           |
|---------------------------|---------------------|-------------------------------------------------------|
| SOURCE_ID                 | INTEGER PRIMARY KEY | Source key referenced by readings                     |
| BRAND                     | TEXT NOT NULL       | Device brand                                          |
| MODEL                     | TEXT NOT NULL       | Device model                                          |
| PRIORITY                  | INTEGER NOT NULL    | User-assigned priority; larger values take precedence |

Do not predefine device sources. When a new source is discovered, prompt the user to assign its priority before accepting its readings. The user must be able to
distinguish the discovered source when setting its priority. Do not invent a source or silently assign a priority when the device cannot be identified or the
prompt has not been completed.

Identify sources by brand and model. For Withings sleep and measure data, use brand `Withings` and the string `model` field; for a sleep series this identifies
the source of every heart-rate sample in that series.

On a timestamp conflict, replace both the rate and source only if the incoming source's priority is **strictly greater** than the stored source's current
priority. Otherwise leave the existing reading unchanged, including when the incoming source is the same device. Compare and update atomically. Equal-priority
sources retain whichever reading arrived first. Discarded readings cannot be recovered locally; changing a source priority does not retroactively change
existing readings.

### BIOMETRIC_BLOOD_PRESSURE

| Column    | Data Type           | Description                      |
|-----------|---------------------|----------------------------------|
| DATE      | INTEGER PRIMARY KEY | Measurement time in Unix seconds |
| SYSTOLIC  | REAL NOT NULL       | Systolic blood pressure in mmHg  |
| DIASTOLIC | REAL NOT NULL       | Diastolic blood pressure in mmHg |

### BIOMETRIC_SLEEP

`start` and `end` are Unix timestamps in seconds for an individual sleep interval.

| Column     | Data Type | Description                                             |
|------------|-----------|---------------------------------------------------------|
| Start Time | INTEGER   | Unix seconds (UTC) representing start of sleep interval |
| End Time   | INTEGER   | Unix seconds (UTC) representing end of sleep interval   |
| Type       | INTEGER   | Foreign key to `BIOMETRIC_SLEEP_TYPE`                   |

### BIOMETRIC_SLEEP_TYPE

| Column | Data Type | Description                       |
|--------|-----------|-----------------------------------|
| Type   | INTEGER   | Unique primary key for sleep type |
| Label  | TEXT      | Display text for sleep type       |

Starts with 5 default values:
0 Sleep state awake
1 Sleep state light
2 Sleep state deep
3 Sleep state rem
4 Sleep manual

### BIOMETRIC_MEASUREMENT_PROGRESS

Table for all bodily circumference measurements that can change over time.

| Column          | Data Type           | Description                       |
|-----------------|---------------------|-----------------------------------|
| DATE            | INTEGER PRIMARY KEY | Measurement time in Unix seconds; |
| LEFT_CALF       | INTEGER                | Measurement in centimeters        |
| RIGHT_CALF      | INTEGER                | Measurement in centimeters        |
| LEFT_THIGH      | INTEGER                | Measurement in centimeters        |
| RIGHT_THIGH     | INTEGER                | Measurement in centimeters        |
| HIP             | INTEGER                | Measured at the fullest point of the buttocks        |
| WAIST           | INTEGER                | Measurement of the smallest point in the waist        |
| ABDOMEN           | INTEGER                | Measurement at exactly the belly button        |
| CHEST           | INTEGER                | Measurement in centimeters        |
| SHOULDER        | INTEGER                | Measurement in centimeters        |
| RIGHT_UPPER_ARM | INTEGER                | Measurement in centimeters        |
| LEFT_UPPER_ARM  | INTEGER                | Measurement in centimeters        |
| RIGHT_FOREARM   | INTEGER                | Measurement in centimeters        |
| LEFT_FOREARM    | INTEGER                | Measurement in centimeters        |
| NECK            | INTEGER                | Measurement in centimeters        |

### CURRENT_EFFORT

| Column      | Data Type | Description                                              |
|-------------|-----------|----------------------------------------------------------|
| Start Date  | INTEGER   | Unix seconds (UTC) representing start date of the effort |
| Type        | INTEGER   | Foreign key to `EFFORT_TYPE`                             |
| Description | TEXT      | User defined description of the effort                   |

### EFFORT_TYPE

Starts with 3 default values:

(1,"Bulk")
(2,"Cut")
(3,"Maintain")

| Column | Data Type | Description                        |
|--------|-----------|------------------------------------|
| KEY    | INTEGER   | Primary key of effort type         |
| Text   | TEXT      | Text representation of effort type |

### NUTRITION

`NUTRITION` stores the daily nutrition export from Cronometer in the application's SQLite database. Each row represents one calendar date; `DATE` is the primary
key. Store the exported calendar date as the Unix timestamp in seconds for midnight UTC on that date, without shifting the date to the local timezone.

All nutrient columns are nullable `REAL` values in the units shown below. Store the exported numeric value without converting or rounding it; an empty value is
`NULL`, not zero. Zero is a valid measurement. The Cronometer header is the exact export column mapped to each database column.

| SQLite column        | Type                | Unit               | Cronometer export column   |
|----------------------|---------------------|--------------------|----------------------------|
| DATE                 | INTEGER PRIMARY KEY | Unix seconds (UTC) | Date                       |
| ENERGY               | REAL                | kcal               | Energy (kcal)              |
| ALCOHOL              | REAL                | g                  | Alcohol (g)                |
| ASH                  | REAL                | g                  | Ash (g)                    |
| BETA_HYDROXYBUTYRATE | REAL                | g                  | Beta-Hydroxybutyrate (g)   |
| CAFFEINE             | REAL                | mg                 | Caffeine (mg)              |
| OXALATE              | REAL                | mg                 | Oxalate (mg)               |
| PHYTATE              | REAL                | mg                 | Phytate (mg)               |
| WATER                | REAL                | g                  | Water (g)                  |
| VITAMIN_B1           | REAL                | mg                 | B1 (Thiamine) (mg)         |
| VITAMIN_B2           | REAL                | mg                 | B2 (Riboflavin) (mg)       |
| VITAMIN_B3           | REAL                | mg                 | B3 (Niacin) (mg)           |
| VITAMIN_B5           | REAL                | mg                 | B5 (Pantothenic Acid) (mg) |
| VITAMIN_B6           | REAL                | mg                 | B6 (Pyridoxine) (mg)       |
| VITAMIN_B12          | REAL                | µg                 | B12 (Cobalamin) (µg)       |
| ALPHA_CAROTENE       | REAL                | µg                 | Alpha-carotene (µg)        |
| BETA_TOCOPHEROL      | REAL                | mg                 | Beta Tocopherol (mg)       |
| BETA_CAROTENE        | REAL                | µg                 | Beta-carotene (µg)         |
| BETA_CRYPTOXANTHIN   | REAL                | µg                 | Beta-cryptoxanthin (µg)    |
| BIOTIN               | REAL                | µg                 | Biotin (µg)                |
| CHOLINE              | REAL                | mg                 | Choline (mg)               |
| DELTA_TOCOPHEROL     | REAL                | mg                 | Delta Tocopherol (mg)      |
| FOLATE               | REAL                | µg                 | Folate (µg)                |
| GAMMA_TOCOPHEROL     | REAL                | mg                 | Gamma Tocopherol (mg)      |
| LUTEIN_ZEAXANTHIN    | REAL                | µg                 | Lutein+Zeaxanthin (µg)     |
| LYCOPENE             | REAL                | µg                 | Lycopene (µg)              |
| RETINOL              | REAL                | µg                 | Retinol (µg)               |
| VITAMIN_C            | REAL                | mg                 | Vitamin C (mg)             |
| VITAMIN_D            | REAL                | IU                 | Vitamin D (IU)             |
| VITAMIN_E            | REAL                | mg                 | Vitamin E (mg)             |
| VITAMIN_K            | REAL                | µg                 | Vitamin K (µg)             |
| CALCIUM              | REAL                | mg                 | Calcium (mg)               |
| CHROMIUM             | REAL                | µg                 | Chromium (µg)              |
| COPPER               | REAL                | mg                 | Copper (mg)                |
| FLUORIDE             | REAL                | µg                 | Fluoride (µg)              |
| IODINE               | REAL                | µg                 | Iodine (µg)                |
| IRON                 | REAL                | mg                 | Iron (mg)                  |
| MAGNESIUM            | REAL                | mg                 | Magnesium (mg)             |
| MANGANESE            | REAL                | mg                 | Manganese (mg)             |
| MOLYBDENUM           | REAL                | µg                 | Molybdenum (µg)            |
| PHOSPHORUS           | REAL                | mg                 | Phosphorus (mg)            |
| POTASSIUM            | REAL                | mg                 | Potassium (mg)             |
| SELENIUM             | REAL                | µg                 | Selenium (µg)              |
| SODIUM               | REAL                | mg                 | Sodium (mg)                |
| ZINC                 | REAL                | mg                 | Zinc (mg)                  |
| NET_CARBS            | REAL                | g                  | Net Carbs (g)              |
| CARB                 | REAL                | g                  | Carbs (g)                  |
| FIBER                | REAL                | g                  | Fiber (g)                  |
| INSOLUBLE_FIBER      | REAL                | g                  | Insoluble Fiber (g)        |
| SOLUBLE_FIBER        | REAL                | g                  | Soluble Fiber (g)          |
| FRUCTOSE             | REAL                | g                  | Fructose (g)               |
| GALACTOSE            | REAL                | g                  | Galactose (g)              |
| GLUCOSE              | REAL                | g                  | Glucose (g)                |
| LACTOSE              | REAL                | g                  | Lactose (g)                |
| MALTOSE              | REAL                | g                  | Maltose (g)                |
| STARCH               | REAL                | g                  | Starch (g)                 |
| SUCROSE              | REAL                | g                  | Sucrose (g)                |
| SUGARS               | REAL                | g                  | Sugars (g)                 |
| ADDED_SUGARS         | REAL                | g                  | Added Sugars (g)           |
| SUGAR_ALCOHOL        | REAL                | g                  | Sugar Alcohol (g)          |
| FAT                  | REAL                | g                  | Fat (g)                    |
| CHOLESTEROL          | REAL                | mg                 | Cholesterol (mg)           |
| FAT_MONOUNSATURATED  | REAL                | g                  | Monounsaturated (g)        |
| FAT_POLYUNSATURATED  | REAL                | g                  | Polyunsaturated (g)        |
| FAT_SATURATED        | REAL                | g                  | Saturated (g)              |
| TRANS_FATS           | REAL                | g                  | Trans-Fats (g)             |
| OMEGA_3              | REAL                | g                  | Omega-3 (g)                |
| ALA                  | REAL                | g                  | ALA (g)                    |
| DHA                  | REAL                | g                  | DHA (g)                    |
| EPA                  | REAL                | g                  | EPA (g)                    |
| OMEGA_6              | REAL                | g                  | Omega-6 (g)                |
| AA                   | REAL                | g                  | AA (g)                     |
| LA                   | REAL                | g                  | LA (g)                     |
| PHYTOSTEROL          | REAL                | mg                 | Phytosterol (mg)           |
| ALANINE              | REAL                | g                  | Alanine (g)                |
| ARGININE             | REAL                | g                  | Arginine (g)               |
| ASPARTIC_ACID        | REAL                | g                  | Aspartic acid (g)          |
| CYSTINE              | REAL                | g                  | Cystine (g)                |
| GLUTAMIC_ACID        | REAL                | g                  | Glutamic acid (g)          |
| GLYCINE              | REAL                | g                  | Glycine (g)                |
| HISTIDINE            | REAL                | g                  | Histidine (g)              |
| HYDROXYPROLINE       | REAL                | g                  | Hydroxyproline (g)         |
| ISOLEUCINE           | REAL                | g                  | Isoleucine (g)             |
| LEUCINE              | REAL                | g                  | Leucine (g)                |
| LYSINE               | REAL                | g                  | Lysine (g)                 |
| METHIONINE           | REAL                | g                  | Methionine (g)             |
| PHENYLALANINE        | REAL                | g                  | Phenylalanine (g)          |
| PROLINE              | REAL                | g                  | Proline (g)                |
| PROTEIN              | REAL                | g                  | Protein (g)                |
| SERINE               | REAL                | g                  | Serine (g)                 |
| THREONINE            | REAL                | g                  | Threonine (g)              |
| TRYPTOPHAN           | REAL                | g                  | Tryptophan (g)             |
| TYROSINE             | REAL                | g                  | Tyrosine (g)               |
| VALINE               | REAL                | g                  | Valine (g)                 |

#### Import behavior

* Create the table if it does not exist. Manual and automatic daily nutrition imports use the same import path.
* Match values by header name, not column position. Require each listed header exactly once; reject missing, duplicate, or unexpected headers rather than
  silently losing data.
* Validate each date and each nonempty nutrient value before writing. Reject invalid dates, nonnumeric or non-finite values, duplicate dates, and rows outside
  the requested date range; do not partially import invalid data.
* Insert new dates and update all nutrient values for dates already present, including replacing prior values with `NULL` when the new data contains an empty
  field. Leave dates not present in the import unchanged.
* Write all rows from an import in one database transaction; roll back the entire import on any failure. Otherwise valid data with no rows is a successful
  no-op.
* Record the import trigger time in `cronometer.import_time` only after the data request and database transaction both succeed. A request or database failure
  leaves existing data and the timestamp unchanged and is reported as a failure. SQLite and settings.json are separate persistence stores; if updating settings
  fails after the transaction commits, report the operation as failed and leave the timestamp unchanged so a later import can safely retry the upsert.

## Settings Design

Profile settings are edited on the Settings page. Chart display settings are edited in the Biometrics header and persisted in the same settings section.

```json
{
  biometrics
  {
    "idealBmiUpperBound": 27,
    "idealBmiLowerBound": 24,
    "height": 180,
    "dateOfBirth": '<Unix timestamp in seconds>',
    "sex": 'M/F',
    "showTitles": true,
    "chartHeight": 320
  }
}
```

* **sex**: Users sex assigned at birth.
* **showTitles**: Whether chart titles are visible; defaults to true.
* **chartHeight**: Shared chart height in pixels, 160–640 in steps of 40; defaults to 320.
* **dateOfBirth**: Users date of birth.
* **height**: Users height in cm.
* **idealBmiUpperBound**: The upper bound of the users ideal BMI.
* **idealBmiLowerBound**: The lower bound of the users ideal BMI.
