import { definePluginUi, deviceFields, devicesTab, settingsTab, supportTab } from '@bwp91/plugin-ui-kit'

import logo from '../branding/Homebridge_x_ControlMySpa.png'
import Dashboard from './Dashboard.vue'
import Intro from './Intro.vue'

export default definePluginUi({
  name: 'homebridge-controlmyspa',
  logo: { src: logo, width: '60%' },
  firstConfig: { name: 'ControlMySpa' },
  intro: Intro,
  tabs: [
    settingsTab(),
    {
      id: 'dashboard',
      component: Dashboard,
      keep: true,
      label: 'Dashboard',
    },
    devicesTab({
      fields: deviceFields({
        id: device => device.context.device?._id,
        // The name that it has in the settings
        idLabel: 'Spa ID',
        serialNumber: device => device.context.device?.serialNumber,
        more: [
          {
            label: 'Default Spa',
            value: device => device.context.device?.isDefault
              ? 'Yes'
              : 'No',
          },
        ],
      }),
      config: {
        lists: ['options.devices'],
        idKey: 'spaId',
        idOf: device => device.context.device?._id,
        exactId: true,
        newEntry: device => ({ spaId: device.context.device._id, configDeviceName: device.displayName }),
        hideKey: 'hide_device',
      },
    }),
    supportTab(),
  ],
})
