import { render, h } from 'preact';
import { App } from './ui/App';

const root = document.getElementById('app');
if (root) {
  render(h(App, null), root);
}
