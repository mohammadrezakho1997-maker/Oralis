import React, { useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  LIVING_CELL_ABILITY_INFO,
  LivingCellAbilityId,
  LivingCellHUDState,
} from '../game/livingCell/types';
import {
  MATERIAL_TRAITS,
  MaterialCategory,
  OralisEvolutionState,
  OralisExpression,
} from '../game/types';

interface JournalModalProps {
  evolution: OralisEvolutionState;
  livingCellHud?: LivingCellHUDState;
  expression: OralisExpression;
  initialTab?: 'discoveries' | 'sheet';
  onClose: () => void;
}

const CATEGORIES: MaterialCategory[] = [
  'organic',
  'mineral',
  'water',
  'bioluminescent',
  'flexible',
];

const LIVING_CELL_ABILITIES: LivingCellAbilityId[] = [
  'replication',
  'viral_rewrite',
  'morphogenesis',
  'wallbreak',
];

const LIVING_CELL_CHAMBERS = [
  { id: 'area_a', name: 'Area A — The Awakening Hollow', desc: 'Lower western cellular basin surrounded by geodesic cyan domes.' },
  { id: 'area_b', name: 'Area B — The Replication Colony', desc: 'Dividing symbiont organisms & dual pressure-plate ledge.' },
  { id: 'area_c', name: 'Area C — The Viral Garden', desc: 'Glowing magenta flora, spiked viral vectors & rewriteable bridges.' },
  { id: 'area_d', name: 'Area D — The Cell Interior (Nucleus)', desc: 'Giant translucent Nucleus housing the rotating 3D DNA Double Helix & Ribosomes.' },
  { id: 'area_e', name: 'Area E — Cyan Liquid Pools', desc: '3D sculpted pools with underwater arches & submerged cellular shards.' },
  { id: 'area_f', name: 'Area F — Cell Wall, Transport Channel & Growth Core', desc: 'Wallbreak matrix, Phospholipid Bilayer Iris & Growth Chamber Finale.' },
];

const CHARACTER_SHEET_SRC = '/assets/aistudio/8C96FB46-39E4-4E58-846B-41A20F12AC7A_36a072b9.png';

export const JournalModal: React.FC<JournalModalProps> = ({
  evolution,
  livingCellHud,
  expression,
  initialTab = 'discoveries',
  onClose,
}) => {
  const [tab, setTab] = useState<'discoveries' | 'sheet'>(initialTab);
  const [zoomed, setZoomed] = useState(false);

  return (
    <div className="absolute inset-0 z-30 bg-[#070b0f]/86 flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-3xl max-h-[88vh] bg-[#101820] border border-[#ffffff20] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-[#ffffff14]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('discoveries')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'discoveries'
                  ? 'bg-[#e8a7a3] text-[#170f10]'
                  : 'bg-[#17232d] text-[#a7bdb7] hover:text-[#eef3f1]'
              }`}
            >
              {livingCellHud
                ? `Living Cell Codex (${livingCellHud.unlockedAbilities.length}/4)`
                : `Ecosystem Journal (${evolution.discoveredCategories.length}/5)`}
            </button>
            <button
              type="button"
              onClick={() => setTab('sheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'sheet'
                  ? 'bg-[#e8a7a3] text-[#170f10]'
                  : 'bg-[#17232d] text-[#a7bdb7] hover:text-[#eef3f1]'
              }`}
            >
              Oralis Stage 0 Sheet
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-[#ffffff10] text-[#dce7e3] flex items-center justify-center hover:bg-[#ffffff1c]"
            aria-label="Close journal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab 1: Biological Discoveries */}
        {tab === 'discoveries' ? (
          livingCellHud ? (
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#96ada6]">
                <span>Level 01: The Living Cell — First Discovery</span>
                <span className="tabular-nums text-[#6ce3ef]">
                  {livingCellHud.collectedCount}/{livingCellHud.totalCollectibles} Specimens Collected
                </span>
              </div>

              {LIVING_CELL_ABILITIES.map((abId) => {
                const info = LIVING_CELL_ABILITY_INFO[abId];
                const unlocked = livingCellHud.unlockedAbilities.includes(abId);
                return (
                  <div
                    key={abId}
                    className="rounded-xl p-3.5 border"
                    style={{
                      borderColor: unlocked ? `${info.color}66` : 'rgba(255,255,255,0.1)',
                      backgroundColor: unlocked ? 'rgba(20, 32, 42, 0.88)' : 'rgba(15, 22, 28, 0.6)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{
                            backgroundColor: unlocked ? info.color : 'rgba(255,255,255,0.2)',
                          }}
                        />
                        <span className="text-sm font-semibold text-[#eef3f1]">
                          {unlocked ? info.name : `Undiscovered Ability · ${info.shortLabel}`}
                        </span>
                      </div>
                      <span className="text-[11px] uppercase tracking-wider text-[#95aca5]">
                        {info.area.split('—')[0].trim()}
                      </span>
                    </div>

                    {unlocked ? (
                      <>
                        <p className="text-xs text-[#b5c7c1] mt-1.5 leading-relaxed">
                          {info.description}
                        </p>
                        <p className="text-xs font-medium mt-1.5" style={{ color: info.color }}>
                          Usage: {info.usage}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#70857e] mt-1.5">
                        Explore {info.area} and absorb biological carriers to unlock this evolutionary trait.
                      </p>
                    )}
                  </div>
                );
              })}

              <div className="pt-2 border-t border-[#ffffff14]">
                <h3 className="text-xs uppercase tracking-wider text-[#8ea59e] mb-2">
                  Microscopic Chambers (3D Cellular Geography)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {LIVING_CELL_CHAMBERS.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-xl p-2.5 bg-[#141f28] border border-[#ffffff12]"
                    >
                      <div className="text-xs font-semibold text-[#d9ebe6]">{ch.name}</div>
                      <div className="text-[11px] text-[#8ea59e] mt-0.5 leading-snug">
                        {ch.desc}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
              <div className="flex items-center justify-between text-xs text-[#96ada6]">
                <span>Stage 0 — The Little Cup · Micro-Universe Form</span>
                <span className="tabular-nums">{evolution.totalAbsorbed} Specimens Absorbed</span>
              </div>

              {CATEGORIES.map((cat) => {
                const spec = MATERIAL_TRAITS[cat];
                const discovered = evolution.discoveredCategories.includes(cat);
                return (
                  <div
                    key={cat}
                    className="rounded-xl p-3.5 border"
                    style={{
                      borderColor: discovered ? `${spec.accentColor}55` : 'rgba(255,255,255,0.1)',
                      backgroundColor: discovered ? 'rgba(22, 33, 41, 0.85)' : 'rgba(15, 22, 28, 0.6)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{
                            backgroundColor: discovered ? spec.accentColor : 'rgba(255,255,255,0.2)',
                          }}
                        />
                        <span className="text-sm font-semibold text-[#eef3f1]">
                          {discovered ? spec.abilityName : 'Unidentified Specimen'}
                        </span>
                      </div>
                      <span className="text-[11px] uppercase tracking-wider text-[#95aca5]">
                        {discovered ? spec.scientificTag : cat}
                      </span>
                    </div>

                    {discovered ? (
                      <>
                        <p className="text-xs text-[#b5c7c1] mt-1.5 leading-relaxed">
                          {spec.description}
                        </p>
                        <p
                          className="text-xs font-medium mt-1.5"
                          style={{ color: spec.accentColor }}
                        >
                          Adaptation: {spec.gameplayEffect}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#6f827c] mt-1.5">
                        Explore the extracellular ecosystem and absorb a {cat} specimen to record its biological traits.
                      </p>
                    )}
                  </div>
                );
              })}

              {evolution.history.length > 0 && (
                <div className="pt-2 border-t border-[#ffffff14]">
                  <h3 className="text-xs uppercase tracking-wider text-[#8ea59e] mb-2">
                    Recent Assimilation Log
                  </h3>
                  <div className="space-y-1.5">
                    {evolution.history.slice(0, 6).map((item, idx) => (
                      <div
                        key={`${item.specimenId}-${idx}`}
                        className="flex items-center justify-between text-xs text-[#bfd0ca] bg-[#ffffff06] px-3 py-1.5 rounded-lg"
                      >
                        <span>{item.name}</span>
                        <span className="text-[#8ba19a] uppercase text-[10px]">{item.category}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          /* Tab 2: Official Stage 0 Character Sheet */
          <div className="p-4 sm:p-5 overflow-y-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#adc3bc]">
              <div>
                <span className="font-semibold text-[#f2dedc]">Stage 0 — The Little Cup</span>
                <span className="text-[#8da49d] ml-2">
                  Head ~55% · Body ~45% · Expression: <span className="capitalize text-[#e8a7a3]">{expression}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setZoomed(!zoomed)}
                className="px-2.5 py-1 rounded-lg bg-[#192631] border border-[#ffffff1c] text-xs text-[#dce8e3] flex items-center gap-1.5"
              >
                {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                {zoomed ? 'Fit View' : 'Inspect 2×'}
              </button>
            </div>

            <div className="w-full overflow-auto rounded-xl border border-[#ffffff18] bg-[#080c10] touch-pan-x touch-pan-y">
              <img
                src={CHARACTER_SHEET_SRC}
                alt="THE ORALIS Stage 0 — The Little Cup Character Sheet"
                className={zoomed ? 'w-[180%] max-w-none h-auto block' : 'w-full h-auto block'}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-[#9eb4ad]">
              <div className="bg-[#141f28] rounded-lg p-2.5 border border-[#ffffff10]">
                <div className="text-[#e8a7a3] font-semibold">Anatomy</div>
                <div>Sealed Dorsal Mouth · Flexible Spine · Adhesive Pads</div>
              </div>
              <div className="bg-[#141f28] rounded-lg p-2.5 border border-[#ffffff10]">
                <div className="text-[#e8a7a3] font-semibold">Eyes</div>
                <div>Photoreceptive Crimson Iris · Moist Eyelids</div>
              </div>
              <div className="bg-[#141f28] rounded-lg p-2.5 border border-[#ffffff10]">
                <div className="text-[#e8a7a3] font-semibold">Locomotion</div>
                <div>Idle · Crawl · Walk · Agile Run · Small Burst Jump</div>
              </div>
              <div className="bg-[#141f28] rounded-lg p-2.5 border border-[#ffffff10]">
                <div className="text-[#e8a7a3] font-semibold">Target Platforms</div>
                <div>iOS &amp; Android Mobile Touch + 60 FPS WebGL</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
