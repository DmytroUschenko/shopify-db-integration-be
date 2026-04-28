import { ConfigNamespaceMeta } from '../config-registry/config-meta.types';

export const ORDER_CONFIG_KEY = 'order';

export const orderDefaultConfig = {
  general: {
    enabled: true,
  },
  export: {
    enabled: true,
    format: 'csv',
  },
  sync: {
    enabled: false,
  },
};

export const orderConfigMeta: ConfigNamespaceMeta = {
  moduleLabel: 'Order',
  fields: {
    'general.enabled': {
      groupLabel: 'General',
      keyLabel: 'Enabled',
      fieldType: 'select',
      options: [
        { label: 'Yes', value: true },
        { label: 'No', value: false },
      ],
    },
  },
};
