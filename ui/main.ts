import { definePluginUi, devicesTab, settingsTab, supportTab } from '@bwp91/plugin-ui-kit'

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
      fields: [
        {
          label: 'Spa ID',
          value: device => device.context.device?._id,
        },
        {
          label: 'Serial Number',
          value: device => device.context.device?.serialNumber,
        },
        {
          label: 'Default Spa',
          value: device => device.context.device?.isDefault
            ? 'Yes'
            : 'No',
        },
      ],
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
