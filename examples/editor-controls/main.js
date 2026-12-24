import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/disclosure';
import '@ahling_dev/agent-ui-core/components/select';
import '@ahling_dev/agent-ui-core/components/separator';
import '@ahling_dev/agent-ui-core/components/toolbar';

const editor = document.querySelector('#editor');
const drafts = document.querySelector('#drafts');
const title = document.querySelector('#title');
const draft = document.querySelector('#draft');
const style = document.querySelector('#style');
const status = document.querySelector('#status');
const bold = document.querySelector('#bold');
const italic = document.querySelector('#italic');
const more = document.querySelector('#more');
const extra = document.querySelector('#extra');
const back = document.querySelector('#back');
const resume = document.querySelector('#resume');

let savedDraft;

back.accessibleLabel = 'Back to drafts';
back.iconOnly = true;
back.iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18L9 12L15 6"/></svg>';
bold.accessibleLabel = 'Bold';
italic.accessibleLabel = 'Italic';
bold.pressed = false;
italic.pressed = false;
more.expanded = false;
style.options = [
  { value: 'body', label: 'Body text' },
  { value: 'heading', label: 'Heading' },
];
style.value = 'body';

function onActivate(button, action) {
  button.addEventListener('aui-button-activated', action);
}

function showEditor(visible) {
  editor.hidden = !visible;
  drafts.hidden = visible;
  (visible ? title : resume).focus();
}

function showMore(visible) {
  extra.hidden = !visible;
  more.expanded = visible;
}

function applyFormatting() {
  draft.classList.toggle('bold', bold.pressed);
  draft.classList.toggle('italic', italic.pressed);
  draft.classList.toggle('heading', style.value === 'heading');
}

for (const button of [bold, italic]) {
  onActivate(button, () => {
    button.pressed = !button.pressed;
    applyFormatting();
  });
}
style.addEventListener('aui-select-changed', applyFormatting);
onActivate(more, () => showMore(extra.hidden));
onActivate(document.querySelector('#clear'), () => {
  bold.pressed = false;
  italic.pressed = false;
  style.value = 'body';
  applyFormatting();
  showMore(false);
  more.focus();
});
extra.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  showMore(false);
  more.focus();
});
onActivate(document.querySelector('#save'), () => {
  savedDraft = {
    title: title.value.trim() || 'Untitled document',
    text: draft.value,
    bold: bold.pressed,
    italic: italic.pressed,
    style: style.value,
  };
  resume.label = savedDraft.title;
  status.textContent = 'Draft saved for this session.';
});
onActivate(back, () => showEditor(false));
onActivate(resume, () => {
  if (savedDraft) {
    title.value = savedDraft.title;
    draft.value = savedDraft.text;
    bold.pressed = savedDraft.bold;
    italic.pressed = savedDraft.italic;
    style.value = savedDraft.style;
    applyFormatting();
  }
  showEditor(true);
});
onActivate(document.querySelector('#example'), () => {
  title.value = 'Project handoff';
  draft.value = 'Review the delivery window with Operations before the next shift.';
  status.textContent = '';
  showEditor(true);
});
