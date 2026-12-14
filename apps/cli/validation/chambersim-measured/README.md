# ChamberSim Reloaded measured loads

The four `.csv` files are ChamberSim Reloaded's `data/measurements/` files at commit
[721b2d55](https://github.com/Schildkroet/ChamberSim-Reloaded/tree/721b2d55e03eb46077e19fc033bc4a30ec683c04/data/measurements),
unchanged: loads measured by the Beschussamt München, the DEVA test lab, a national proof house and the ChamberSim
Reloaded project's chronograph. They are licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (`LICENSES/CC-BY-SA-4.0.txt`), credit: "ChamberSim
Reloaded project database".

`map.json` is ours, under the same license: it names each cartridge and powder by its catalog id, and gives
ChamberSim Reloaded's case volume `V` (`data/calibers/`, same commit) for the cartridges whose catalog record has no
capacity. `apps/cli/scripts/measured-check.mts` reads both. The loads are an outside check of the model, not load
data and not catalog records.
