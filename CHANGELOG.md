# Change Log

All notable changes to `@homebridge-plugins/homebridge-controlmyspa` will be documented in this file.

## v1.4.1 (Pending Release)

### Changed

- docs: make the app icon in the logo as big as in the other plugins
- chore(github): let Dependabot check for updates once a month, with small updates together
- chore: remove ts-node, nodemon and typedoc, which nothing uses
- ci: use the same release workflow as the other plugins
- fix(ui): give the settings page the same look as in the other plugins
- chore(github): use the default code scanning of github, without a workflow file
- chore(lint): turn off three old rules for vue files
- chore(deps): dependency updates

## v1.4.0 (2026-12-31)

### Changed

- chore(deps): update the antfu eslint config to v11
- feat(ui): use the shared settings page of the homebridge plugins
- chore(deps): dependency updates

## v1.3.2 (2026-12-28)

### Changed

- fix: wait longer and longer between logins when controlmyspa refuses them
- fix: keep looking for the spas when they are not found at startup
- fix: show restored tiles as not responding until the spa is found, instead of old values
- fix: do not show the heater as off or the water as 10 °C when the spa's state is not known
- fix: keep a tile when an answer from the spa leaves its pump, blower or light out
- docs: use the new certified by homebridge badge in the readme

## v1.3.1 (2026-12-27)

### Changed

- chore(deps): dependency updates
- fix(build): list the node.js types in tsconfig, a dependency stopped loading them
- docs(ui): add the energy estimate and dashboard to the support tab

## v1.3.0 (2026-11-14)

### Changed

- ci: update github actions to their latest versions (#27)
- fix(schema): give the default logging choice a value, so the ui stops flagging it as missing
- docs: show two-speed pumps as fans, homebridge 1.11.4 support, and fix the readme links
- feat: estimate each spa's power and energy for apple home, with a dashboard tab (#33) (@Wazza151)
- ci: publish releases with node.js v26, the current lts
- chore(deps): dependency updates

## v1.2.2 (2026-10-18)

### Changed

- chore(deps): dependency updates

## v1.2.1 (2026-08-28)

### Changed

- fix: step a pump from low to off through high, the only route the spa's own control has
- fix: walk every pump transition one cycle step at a time, with a pause between commands
- chore(deps): dependency updates

## v1.2.0 (2026-08-24)

### Changed

- fix(schema): require the plugin logging level to drop the duplicate none entry
- feat: log what the spa reports each pump, blower and light can do, so multi-speed support can be worked out
- feat: show a two-speed pump as a fan, so speed 1 and speed 2 are one slider instead of two presses
- chore(deps): dependency updates

## v1.1.2 (2026-08-13)

### Changed

- fix: keep debug warnings, errors and successes out of the log unless debug is on
- chore(deps): dependency updates

## v1.1.1 (2026-08-09)

### Changed

- chore: keep test files out of the published package
- chore(github): run the build and tests in ci, on node 22, 24 and 26
- chore: use the same lint setup across every plugin
- chore: add a changelog:sync script to populate the pending section from the commits
- chore: count a repeated commit subject once when syncing the changelog
- chore(github): check the changelog against the commits in ci
- chore(deps): dependency updates
- docs: add node 26 to the supported node versions
- chore: allow dependency install scripts by package name rather than pinned version, so a version bump cannot silently block a native build
- chore: exclude test files and the test config from the published package
- fix: say once when the controlmyspa cloud stops responding, and again when it is back, instead of a line for every failed check
- fix: restore debug logging when the plugin runs in a child bridge
- fix: keep the spa accessories when the account list comes back empty
- fix: keep the jets, blower and light tiles when a poll returns no components
- fix: recover from a connection dropped mid-response instead of stopping every poll
- fix: always send a heater mode change, rather than trusting the cached mode
- fix: cancel a pending settle poll when homebridge shuts down
- fix: reject a refresh rate so large it would make the plugin poll every millisecond

## v1.1.0 (2026-07-27)

### Changed

- chore(github): allow the codeql scan to be started manually
- chore(github): stop concurrent release runs racing for the same version
- chore(github): use the shared homebridge action to deprecate past pre-releases
- docs(github): name this plugin's devices in the issue forms instead of meater
- feat(ui): add a custom ui with settings, my devices and support tabs, including the device picker
- style(ui): standardise the custom ui layout and sync the support tab with the readme
- feat(ui): add a remove all devices action to the my devices tab
- chore: declare the supports-hap transport keyword for the homebridge ui
- chore(deps): dependency updates
- docs(changelog): list every unreleased commit in the pending section

## v1.0.4 (2026-07-20)

### Changed

- fix(schema): give the logging levels clear, distinct names
- chore(deps): dependency updates

## v1.0.3 (2026-07-18)

### Changed

- chore(deps): dependency updates

## v1.0.2 (2026-07-17)

### Changed

- chore: add the verified by homebridge badge to the readme
- chore: add the homebridge prefix to the plugin display name

## v1.0.1 (2026-07-17)

### Changed

- fix: use a valid json schema required declaration in the config schema

## v1.0.0 (2026-07-17)

### Changed

- feat: initial release with water temperature control, heater mode, jets, blower, lights and panel lock
