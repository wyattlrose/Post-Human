## User Experience Design

This page shows each measurement as an individual line chart in a grid of two rows and seven columns.
For now, reuse the existing line-chart component, even though it is not yet optimized for compact charts.

## Layout
### Header
#### Time Range Settings
See [Biometric Time Range Settings](../_spec.md#time-range-settings)

#### Input
An Input button opens a centered modal above the dashboard. The modal contains a date field
and labeled numeric centimeter inputs for every measurement. Display `cm` as a non-editable suffix
inside each text input, immediately after its value, rather than in the label. Arrange single measurements vertically
and pair left and right measurements on the same row; stack them on narrow screens. Keep Save and
Cancel visible while the fields scroll on small screens. Escape and Cancel close without saving.
The suffix is non-selectable and non-interactive. Center the form horizontally at half the modal body width.

The date defaults to today and cannot be in the future. Entries created by this form use local
midnight as their timestamp. Selecting a date loads the entry at that exact timestamp for editing;
other timestamped entries, even on the same date, are not overwritten. Confirm before switching
dates if there are unsaved edits. Blank inputs are stored as NULL, not zero. Accept finite positive
decimal values and require at least one measurement. On save, write all fields atomically; show an
error and retain the form if the save fails. A successful save closes the modal and refreshes the
charts without changing the selected time range.

## Technical Design

Use a reusable native-dialog modal component. Validate all input in the main process as well as
the renderer. Publish a measurement data change after a successful write and use the biometric
refresh queue to reload charts and update the lifetime domain when necessary.
Empty measurement charts use default y bounds of 0 and 50 and an x default range of 28 days
in seconds; the selected shared time range takes precedence over the x default.

## Persistence Design
See [Biometric Persistence Design](../_spec.md)
