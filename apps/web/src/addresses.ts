import release from "./release.json";

export const repository = "https://github.com/patkam/mockvia";
export const probevia = "https://github.com/patkam/probevia";
export const releases = `${repository}/releases`;
export const releasePage = (version: string) => `${releases}/tag/v${version}`;

const fileInRelease = (name: string) =>
  `${releases}/download/v${release.version}/${name}`;

export const installers = {
  msi: fileInRelease(`Mockvia_${release.version}_x64_en-US.msi`),
  arm: fileInRelease(`Mockvia_${release.version}_aarch64.dmg`),
  intel: fileInRelease(`Mockvia_${release.version}_x64.dmg`),
};
export const example = fileInRelease("shop-demo.zip");
