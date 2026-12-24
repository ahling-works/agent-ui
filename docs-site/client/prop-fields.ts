type PropIssue = { readonly path: readonly PropertyKey[]; readonly message: string };
type Validate = (value: unknown) => PropIssue | undefined;

export function finiteJsonNumber(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new RangeError('JSON numbers must be finite. Use a smaller number.');
  }
  return value;
}

function issueText(name: string, issue: PropIssue): string {
  const path = issue.path.reduce<string>((field, part) =>
    typeof part === 'number' ? `${field}[${part}]` : `${field}.${String(part)}`, name);
  const message = issue.message === 'Required' ? 'This field is required' : issue.message;
  return `${path}: ${message.replace(/[.!?]$/u, '')}.`;
}

function jsonField(value: unknown, onChange: Change): HTMLTextAreaElement {
  const input = document.createElement('textarea');
  input.className = 'control-json';
  input.spellcheck = false;
  input.value = value === undefined ? '' : JSON.stringify(value, null, 2);
  input.addEventListener('input', () => {
    let parsed: unknown;
    try {
      parsed = input.value.trim() === '' ? undefined : JSON.parse(input.value, finiteJsonNumber);
    } catch (error) {
      onChange(undefined, error instanceof RangeError ? error.message : 'Enter valid JSON.');
      return;
    }
    onChange(parsed);
  });
  return input;
}

type Control = {
  readonly name: string;
  readonly control: 'enum' | 'boolean' | 'number' | 'string' | 'json';
  readonly required: boolean;
  readonly source: 'props' | 'personalization';
  readonly description?: string;
  readonly options?: readonly (string | number | boolean | null)[];
};

type Change = (value: unknown, error?: string) => void;
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function enumField(control: Control, value: unknown, onChange: Change): HTMLSelectElement {
  const input = document.createElement('select');
  const options = control.options ?? [];
  const offset = control.required ? 0 : 1;
  if (offset) input.add(enumOption('(unset)', ''));
  for (const option of options) input.add(enumOption(String(option), String(option)));
  input.selectedIndex = options.findIndex(option => Object.is(option, value)) + offset;
  input.addEventListener('change', () => onChange(options[input.selectedIndex - offset]));
  return input;
}

function enumOption(label: string, value: string): HTMLOptionElement {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function stringField(control: Control, value: unknown, onChange: Change): HTMLInputElement | HTMLTextAreaElement {
  const text = value == null ? '' : String(value);
  const input = document.createElement(text.length > 60 || text.includes('\n') ? 'textarea' : 'input');
  input.value = text;
  input.addEventListener('input', () => onChange(input.value === '' && !control.required ? undefined : input.value));
  return input;
}

function scalarField(kind: 'boolean' | 'number', value: unknown, onChange: Change): HTMLInputElement {
  const input = document.createElement('input');
  if (kind === 'boolean') {
    input.type = 'checkbox';
    input.checked = Boolean(value);
    input.addEventListener('change', () => onChange(input.checked));
  } else {
    input.type = 'number';
    input.value = value == null ? '' : String(value);
    input.addEventListener('input', () => {
      if (input.validity.badInput) onChange(undefined, 'Enter a number.');
      else onChange(input.value === '' ? undefined : input.valueAsNumber);
    });
  }
  return input;
}

function makeField(control: Control, value: unknown, onChange: Change): Field {
  switch (control.control) {
    case 'enum': return enumField(control, value, onChange);
    case 'string': return stringField(control, value, onChange);
    case 'number':
    case 'boolean': return scalarField(control.control, value, onChange);
    case 'json': return jsonField(value, onChange);
  }
}

function fieldError(input: Field, error: HTMLElement, message: string) {
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  error.textContent = message ? `${message} The preview still uses the last valid value.` : '';
}

export function controlField(control: Control, value: unknown, onChange: Change, validate: Validate, instance: string) {
  const wrapper = document.createElement('label');
  wrapper.className = `control control-${control.control}`;
  const name = document.createElement('span');
  name.className = 'control-name';
  name.id = `${instance}-name-${control.name}`;
  name.textContent = control.name;
  const tag = document.createElement('span');
  tag.className = 'nav-tag';
  tag.textContent = control.source === 'personalization' ? 'personalization' : control.required ? 'required' : 'optional';
  name.append(' ', tag);
  const error = document.createElement('span');
  error.className = 'control-error';
  error.id = `${instance}-error-${control.name}`;
  error.setAttribute('role', 'status');
  const input = makeField(control, value, (next, syntaxError) => {
    const issue = syntaxError ? undefined : validate(next);
    const message = syntaxError ?? (issue ? issueText(control.name, issue) : '');
    fieldError(input, error, message);
    if (!message) onChange(next);
  });
  input.name = control.name;
  input.setAttribute('aria-labelledby', name.id);
  input.setAttribute('aria-describedby', error.id);
  wrapper.append(name, input, error);
  if (control.description) {
    const help = document.createElement('span');
    help.id = `${instance}-help-${control.name}`;
    help.className = 'control-help';
    help.textContent = control.description;
    input.setAttribute('aria-describedby', `${help.id} ${error.id}`);
    wrapper.append(help);
  }
  return wrapper;
}
