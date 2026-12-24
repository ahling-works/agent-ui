# Grouping fields and recovering from errors

Use `FieldGroup` when related controls need a shared name, instructions, or
error. The group renders a native `fieldset` with its visible title as the
`legend`. Each control still needs its own label.

```html
<aui-field-group legend="Delivery window" hint="Use local times at the delivery address.">
  <aui-text-input id="delivery-start" label="Start time" value="08:00"></aui-text-input>
  <aui-text-input id="delivery-end" label="End time" value="07:30"></aui-text-input>
</aui-field-group>
```

Set `error` when the correction applies to the group, such as “Choose an end
time after the start.” Use the individual control or its `Field` for errors
that apply to one answer. The group's `aria-describedby` references the
group's help and error. The host keeps the submitted values and decides when
to clear the error.

State notices appear alongside the fields. The controls retain their form
association and focus. The host can disable inputs or submission when its
workflow requires it.

After a failed submit, render a summary before the fields with a focusable
heading and one link or button per error. Give each entry the same correction
the person will find at the field. Focus the summary once after the host
renders it, then focus the labelled control when its entry is activated.
Keep the summary and controls mounted as the person fixes the errors. The
host can call `focus()` on an `aui-text-input` to reach its native input.
