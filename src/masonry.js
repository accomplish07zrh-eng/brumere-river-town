import { Model } from '#lythomere/objects/brumere-everyday-objects/model.js'
import { cutMaterials } from '#lythomere/atmosphere/brumere-surface-finishes/surfaces.js'
import { depositTerrain, streetSurfaces, ground } from './geography.js'
import { buildCivicBuilding } from '#lythomere/architecture/brumere-civic-buildings/civic-buildings.js'
import { buildCivicSquare } from './civic-square.js'
import { buildOrchardHome } from '#lythomere/architecture/brumere-houses-and-shops/orchard-homes.js'
import { paperGarden, cellarGarden } from '#lythomere/nature/brumere-river-gardens/terrace-planting.js'
import { buildImpressionTerrace } from './crest-terrace.js'
import { buildStationQuarter } from '#lythomere/architecture/brumere-civic-buildings/station-quarter.js'
import { ferryGarden } from './ferry-garden.js'
import { buildEastWharf } from './east-wharf.js'
import { buildNeighbourhoodRoutes, buildReadingGarden } from './public-walks.js'
import { makeBuilding } from '#lythomere/architecture/brumere-houses-and-shops/buildings.js'
import { railway, waterfrontLife } from './transit.js'
import { gardens } from './planting.js'
import { courtyards } from './courtyards.js'
import { hillsideBore, boatyard } from './riverside.js'
import { dyeHouse } from '#lythomere/architecture/brumere-civic-buildings/dye-house.js'
import { gaugeSteps } from '#lythomere/architecture/brumere-civic-buildings/gauge-steps.js'
import { washhouse } from '#lythomere/architecture/brumere-civic-buildings/washhouse.js'
import { hillsideOrchard } from './orchard.js'
import { valleyCover, groundDetails } from './landscape.js'

export function buildMasonry(scene, materials, lots, ledger, terrain) {
  const world = new Model(materials)
  const cover = valleyCover(lots)
  if (!terrain) depositTerrain(world, cover)
  streetSurfaces(world)
  const valley = world.finish('Valley and connected lanes')
  if (terrain) valley.add(terrain)
  scene.add(valley)
  const infrastructure = new Model(materials)
  railway(infrastructure)
  hillsideBore(infrastructure, cover)
  boatyard(infrastructure, lots)
  waterfrontLife(infrastructure, ledger)
  gaugeSteps(infrastructure)
  gardens(infrastructure, ledger)
  courtyards(infrastructure, lots, ledger)
  washhouse(infrastructure, ledger)
  dyeHouse(infrastructure,lots.find(l=>l.style==='dyehouse'),ledger)
  hillsideOrchard(infrastructure)
  groundDetails(infrastructure, lots)
  scene.add(infrastructure.finish('Bridges, quays, railway and allotments'))
  const civicGround = new Model(materials)
  buildCivicSquare(civicGround, ledger)
  const marketSquare = civicGround.finish('Market square and orrery fountain')
  const fountainJets = marketSquare.getObjectByName('fountainJet')
  fountainJets.castShadow = false
  fountainJets.renderOrder = 1
  scene.add(marketSquare)
  const stationQuarter = new Model(materials)
  buildStationQuarter(stationQuarter, lots.find(l => l.style === 'stationhouse'), ledger)
  scene.add(stationQuarter.finish('Station hall, court and transfer gallery'))
  const terrace = new Model(materials)
  paperGarden(terrace,ledger)
  buildImpressionTerrace(terrace, lots.find(l=>l.style==='hillgallery'), ledger)
  scene.add(terrace.finish('Printmakers terrace and hillside garden'))
  const easternBank = new Model(materials)
  buildEastWharf(easternBank, ledger)
  ferryGarden(easternBank)
  scene.add(easternBank.finish('Eastern quay, balance bridge and ferry landing'))
  const neighbourhood = new Model(materials)
  buildNeighbourhoodRoutes(neighbourhood, lots, ledger)
  buildReadingGarden(neighbourhood, ledger)
  scene.add(neighbourhood.finish('Orchard lane and pear garden'))
  const districts = new Map()
  for (const l of lots) {
    const cell = Math.floor(l.x / 19) + ',' + Math.floor(l.z / 22)
    if (!districts.has(cell)) districts.set(cell, new Model(materials))
    const district = districts.get(cell)
    cellarGarden(district,l)
    if (l.style === 'hillgallery' || l.style === 'gaugehouse') {
      const fade = { value: 0 }, skin = cutMaterials(materials), shell = new Model(skin)
      buildCivicBuilding(district, l, ledger, { near: shell, roof: shell })
      const group = shell.finish(l.style + ' · removable exterior')
      scene.add(group)
      ledger.rooms.push({ L: l, fade, skin, group })
    } else if (!l.external && !buildCivicBuilding(district, l, ledger) && !buildOrchardHome(district, l)) {
      makeBuilding(district, l, materials, scene, ledger)
    }
    ledger.shadows.push([l.x, ground(l.x, l.z) + 0.077, l.z, l.w * 1.53, l.d * 1.54, l.angle])
  }
  for (const [key, d] of districts) scene.add(d.finish('Street frontage ' + key))
}
