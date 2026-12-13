import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/lib/safety.json' with { type: 'json' }

loadEnglish(englishMessages)

/** test/safety.test.ts keeps README.md equal to it and the i18n lint requires German for every line; English is binding. */
export const safety = {
  intro: /*i18n*/ {
    id: 'safety.intro',
    message:
      'Reloading ammunition is dangerous: excess pressure can destroy a firearm and injure or kill. This software helps you plan, simulate and document. It does not replace published load data, the instructions of your component and equipment makers, or safe practice.',
  },
  items: [
    /*i18n*/ {
      id: 'safety.item.simulations',
      message:
        'Results are simulations, not load data. Never use a result as a charge weight or as proof that a load is safe.',
    },
    /*i18n*/ {
      id: 'safety.item.measured',
      message:
        'Measured pressure and velocity can differ greatly from any simulation. The shown ranges do not include model error.',
    },
    /*i18n*/ {
      id: 'safety.item.noWarning',
      message: 'The absence of a warning does not mean a load is safe.',
    },
    /*i18n*/ {
      id: 'safety.item.data',
      message:
        "Catalogue values for bullets, powders, cartridges and case capacities come from makers' and other publications. They are transcribed or estimated and can be wrong, out of date or differ from your components and lot. The record pages and designers show the confidence class and source of many values. Check the values that drive pressure against the maker's current publication.",
    },
    /*i18n*/ {
      id: 'safety.item.inputs',
      message:
        'Small input errors can change the predicted pressure greatly. Stored values may not match your components. Measure what you can: case capacity, bullet dimensions, seating depth, bullet jump, barrel and chamber dimensions, temperature.',
    },
    /*i18n*/ {
      id: 'safety.item.records',
      message: 'Measurements, statistics, group sizes, scores and records shown here can contain errors.',
    },
    /*i18n*/ {
      id: 'safety.item.workUp',
      message:
        'Work up in small steps from the start charge published by the powder or bullet maker for your exact components. Check every step yourself. Never exceed the published maximum.',
    },
  ],
  outro: /*i18n*/ {
    id: 'safety.outro',
    message:
      'Reloading and shooting are at your own risk: you are responsible for your inputs, loads and safety checks.',
  },
  /** What the dialog shows besides the text: the confirmation above the buttons and the line that English binds. */
  confirm: /*i18n*/ {
    id: 'safety.confirm',
    message: 'Select I accept to accept this notice and continue.',
  },
  binding: /*i18n*/ { id: 'safety.binding', message: 'The English text is binding.' },
}
