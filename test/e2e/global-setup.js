// E2E の前に、画面の枠を前もって束ねる(npm run build:ui と同じ。docs/design/react-migration.md の 3 節)。
// E2E は、npm pack で配るのと同じ dist/ui/studio.bundle.js で動かす。メモリーで束ねる道(開発用)は使わない
import { buildUi } from '../../scripts/build-ui.js';

export default async function globalSetup() {
  delete process.env.STUDIO_UI_DEV;
  await buildUi();
}
