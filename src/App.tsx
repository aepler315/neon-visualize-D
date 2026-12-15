import { useEffect, useRef, useState } from 'react';
import { ExperimentLogView } from './components/ExperimentLogView';
import { LiveStageView } from './components/LiveStageView';
import { MechanismsView } from './components/MechanismsView';
import { SuiteChemistryView } from './components/SuiteChemistryView';
import { TopBar } from './components/TopBar';
import { MixedStereoAudioController } from './engine/audioController';
import {
  buildCanonicalExperiments,
  DEFAULT_MUTATION_CONFIG,
  executeCustomExperiment,
} from './engine/experiments';
import type {
  AppView,
  ExperimentRun,
  MechanismId,
  MutationConfig,
  StereoSourcePresetId,
} from './engine/types';

const STORAGE_KEY = 'stereophony_lab_custom_runs_v1';

function loadInitialExperiments(): ExperimentRun[] {
  const canonical = buildCanonicalExperiments();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return canonical;
    const saved = JSON.parse(raw) as ExperimentRun[];
    if (Array.isArray(saved)) {
      const customOnly = saved.filter((r) => !canonical.some((c) => c.run_id === r.run_id));
      return [...canonical, ...customOnly];
    }
  } catch {
    // Ignore storage read errors
  }
  return canonical;
}

export default function App() {
  const audioControllerRef = useRef<MixedStereoAudioController | null>(null);
  if (!audioControllerRef.current) {
    audioControllerRef.current = new MixedStereoAudioController();
  }

  const [experiments, setExperiments] = useState<ExperimentRun[]>(loadInitialExperiments);
  const defaultChampion = experiments.find((e) => e.run_id === 'EXP-007') ?? experiments[0];

  const [activeView, setActiveView] = useState<AppView>('stage');
  const [activeRunId, setActiveRunId] = useState<string>(defaultChampion.run_id);
  const [activeSuite, setActiveSuite] = useState<MechanismId[]>(defaultChampion.suite_members);
  const [mutationConfig, setMutationConfig] = useState<MutationConfig>(
    defaultChampion.mutation_config
  );
  const [sourcePreset, setSourcePreset] = useState<StereoSourcePresetId>(
    defaultChampion.source_preset
  );
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  useEffect(() => {
    const controller = audioControllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  useEffect(() => {
    try {
      const customRuns = experiments.filter((r) => {
        const num = Number(r.run_id.replace('EXP-', ''));
        return Number.isFinite(num) && num > 7;
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(customRuns));
    } catch {
      // Ignore storage write errors
    }
  }, [experiments]);

  const handleToggleAudio = async () => {
    const controller = audioControllerRef.current!;
    if (isAudioPlaying) {
      controller.stop();
      setIsAudioPlaying(false);
    } else {
      controller.setPreset(sourcePreset);
      await controller.start();
      setIsAudioPlaying(true);
    }
  };

  const handleSelectSourcePreset = (preset: StereoSourcePresetId) => {
    setSourcePreset(preset);
    audioControllerRef.current?.setPreset(preset);
  };

  const handleUploadAudioFile = async (file: File) => {
    const controller = audioControllerRef.current!;
    const name = await controller.loadAudioFile(file);
    setUploadedFileName(name);
    setSourcePreset('uploaded-file');
    if (!isAudioPlaying) {
      await controller.start();
      setIsAudioPlaying(true);
    }
  };

  const handleSelectExperiment = (run: ExperimentRun) => {
    setActiveRunId(run.run_id);
    setActiveSuite([...run.suite_members]);
    setMutationConfig({ ...run.mutation_config });
    setSourcePreset(run.source_preset);
    audioControllerRef.current?.setPreset(run.source_preset);
  };

  const handleLoadExperimentInStage = (run: ExperimentRun) => {
    handleSelectExperiment(run);
    setActiveView('stage');
  };

  const handleToggleMechanism = (id: MechanismId) => {
    setActiveSuite((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev; // Keep at least 1 active on stage
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const handleAuditionSolo = (id: MechanismId) => {
    setActiveSuite([id]);
    setMutationConfig({ ...DEFAULT_MUTATION_CONFIG });
    setActiveView('stage');
  };

  const handleAuditionSuite = (members: MechanismId[]) => {
    setActiveSuite([...members]);
    setActiveView('stage');
  };

  const handleLogCurrentExperiment = (): ExperimentRun => {
    const nextRunNumber = experiments.length + 1;
    const newRun = executeCustomExperiment({
      nextRunNumber,
      parentRunId: activeRunId,
      suiteMembers: activeSuite.length >= 2 ? activeSuite : defaultChampion.suite_members,
      mutationConfig,
      sourcePreset,
    });
    setExperiments((prev) => [...prev, newRun]);
    setActiveRunId(newRun.run_id);
    return newRun;
  };

  const handleExecuteRandomMutation = (): ExperimentRun => {
    const nextRunNumber = experiments.length + 1;
    const presetPool: StereoSourcePresetId[] = [
      'sub-polyrhythm',
      'choral-tape-drift',
      'breakbeat-acid',
      'ambient-impulse',
    ];
    const suitePool: MechanismId[][] = [
      ['isobaric-phase-field', 'lissajous-caustic-ribbon', 'fracture-lattice-caustics'],
      ['isobaric-phase-field', 'catenary-tension-loom', 'entropy-morse-verniers'],
      [
        'isobaric-phase-field',
        'entropy-morse-verniers',
        'lissajous-caustic-ribbon',
        'fracture-lattice-caustics',
      ],
      ['catenary-tension-loom', 'entropy-morse-verniers', 'fracture-lattice-caustics'],
    ];
    const mutationPool: MutationConfig[] = [
      { ...DEFAULT_MUTATION_CONFIG, invertedEnvelope: true, invertNoiseFloorGate: true, stereoLagMs: 180 },
      { ...DEFAULT_MUTATION_CONFIG, quantizeSteps: 8, quantizeHysteresis: 0.05, crossChannelSwap: true },
      { ...DEFAULT_MUTATION_CONFIG, stereoLagMs: 240, quantizeSteps: 6, quantizeHysteresis: 0.04 },
      { ...DEFAULT_MUTATION_CONFIG, invertedEnvelope: true, invertNoiseFloorGate: false, crossChannelSwap: true },
    ];

    const idx = (nextRunNumber - 1) % suitePool.length;
    const newRun = executeCustomExperiment({
      nextRunNumber,
      parentRunId: experiments[experiments.length - 1]?.run_id ?? 'EXP-007',
      suiteMembers: suitePool[idx],
      mutationConfig: mutationPool[idx],
      sourcePreset: presetPool[idx],
    });
    setExperiments((prev) => [...prev, newRun]);
    return newRun;
  };

  return (
    <div
      data-active-view={activeView}
      className="flex min-h-screen flex-col bg-[#080B11] text-[#E2E8F0]"
    >
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        isAudioPlaying={isAudioPlaying}
        onToggleAudio={handleToggleAudio}
      />

      {activeView === 'stage' && (
        <LiveStageView
          audioController={audioControllerRef.current}
          isAudioPlaying={isAudioPlaying}
          experiments={experiments}
          activeRunId={activeRunId}
          activeSuite={activeSuite}
          mutationConfig={mutationConfig}
          sourcePreset={sourcePreset}
          uploadedFileName={uploadedFileName}
          onSelectExperiment={handleSelectExperiment}
          onToggleMechanism={handleToggleMechanism}
          onUpdateMutation={setMutationConfig}
          onSelectSourcePreset={handleSelectSourcePreset}
          onUploadAudioFile={handleUploadAudioFile}
          onLogCurrentExperiment={handleLogCurrentExperiment}
          onOpenExperimentLog={() => setActiveView('experiments')}
        />
      )}

      {activeView === 'mechanisms' && <MechanismsView onAuditionSolo={handleAuditionSolo} />}

      {activeView === 'chemistry' && (
        <SuiteChemistryView activeSuite={activeSuite} onAuditionSuite={handleAuditionSuite} />
      )}

      {activeView === 'experiments' && (
        <ExperimentLogView
          experiments={experiments}
          activeRunId={activeRunId}
          onLoadExperimentInStage={handleLoadExperimentInStage}
          onExecuteRandomMutation={handleExecuteRandomMutation}
        />
      )}
    </div>
  );
}
