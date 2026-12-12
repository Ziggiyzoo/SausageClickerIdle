import { h, render } from 'preact'
import { App } from '../ui/App.tsx'

const root = document.getElementById('app')
if (!root) throw new Error('index.html has no #app element')
render(h(App, null), root)
