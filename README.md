# busy-signal

Show a busy signal in the status bar.

The indicator is read-only. Its tooltip lists active work and recent history.

A base package that provides an easy-to-use API for other packages to signal they are performing a task.

## Features

- **Status indicator** — The orange dot pulses while work is in progress and turns green when idle. Motion pauses during typing, caret movement and window blur. Reduced motion keeps the dot steady.
- **Minimum display duration**: the busy state is shown for at least 1 second to avoid flickering on fast operations.
- **Hover tooltip**: shows the currently running tasks and a history of recently completed ones with their durations.
- **Read-only messages**: displays task information without click actions or context menus.
- **Native activity**: shows active work in the taskbar or Dock, with a total task badge where supported.

![Track a running project target through the busy indicator.](.github/demo.png)

## Installation

To install `busy-signal` search for it in the Install pane of the Lumine settings, or run the command `lumine --install lumine-code/busy-signal`.

## Usage

Other packages report their work through the `busy-signal` service. `create()` returns a provider for work that starts and finishes. The indicator stays busy while any provider has a live message.

```js
consumeBusySignal(busySignal) {
  this.busySignal = busySignal;
  return new Disposable(() => (this.busySignal = null));
},

async scan(root) {
  const provider = this.busySignal?.create();
  provider?.add(`Scanning ${root}`);
  try {
    return await doScan(root);
  } finally {
    provider?.dispose();
  }
}
```

The full contract — the cardinality rule and the `changeTitle` argument order — is in [docs/busy-signal.md](docs/busy-signal.md).

## Customization

The style can be adjusted according to user preferences in the `styles.css` file, e.g. change the dot color while busy:

```css
.busy-signal.busy::before {
  background-color: var(--text-color-error);
}
```

## Services

- [`busy-signal`](docs/busy-signal.md): provided to let other packages report work in progress on the busy indicator.
- `status-bar`: consumed to place the busy indicator tile in the status bar.

## Contributing

Got ideas to make this package better, found a bug, or want to help add new features? Just drop your thoughts on GitHub. Any feedback is welcome!
