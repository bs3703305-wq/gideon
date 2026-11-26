import { LanguageMode } from '../types';

export interface GideonLocaleCopy {
  nav: {
    command: string;
    vault: string;
    voice: string;
    music: string;
    planner: string;
    security: string;
    devices: string;
    workspace: string;
  };
  hud: {
    subtitle: string;
    online: string;
    standby: string;
    systemsOk: string;
    greetingHello: string;
    greetingIam: string;
    greetingReady: string;
    modules: {
      system: string;
      tactical: string;
      database: string;
      map: string;
      combat: string;
      security: string;
      team: string;
      power: string;
    };
    radarTitle: string;
    radarHint: string;
    statusTitle: string;
    statusNominal: string;
    statusTeam: string;
    statusMission: string;
    execute: string;
    voiceBtn: string;
    audioBtn: string;
    visionBtn: string;
    briefBtn: string;
  };
  studyCorner: {
    title: string;
    subtitle: string;
    goalsTitle: string;
    addGoalBtn: string;
    goalPlaceholder: string;
    examTitle: string;
    timerTitle: string;
    motivatorTitle: string;
    dayPlanTitle: string;
    flashcardsTitle: string;
    focusSoundTitle: string;
    visionTitle: string;
  };
}

export function getGideonCopy(lang: LanguageMode): GideonLocaleCopy {
  if (lang === 'si') {
    return {
      nav: {
        command: 'විධාන',
        vault: 'ගබඩාව',
        voice: 'හඬ',
        music: 'සංගීතය',
        planner: 'ඉලක්ක හා අධ්‍යයන',
        security: 'ආරක්ෂක කලාපය',
        devices: 'උපාංග',
        workspace: 'වැඩබිම',
      },
      hud: {
        subtitle: 'AI සහායකයා ◆ උපායමාර්ගික මධ්‍යස්ථානය',
        online: 'සබැඳිව ඇත',
        standby: 'සූදානම්',
        systemsOk: 'පද්ධති: සම්පූර්ණයෙන් ක්‍රියාත්මකයි',
        greetingHello: 'ආයුබෝවන්,',
        greetingIam: 'මම GIDEON SUPER.',
        greetingReady: 'ඔබගේ AI සහායකයා. විධානය සඳහා සූදානම්.',
        modules: {
          system: 'පද්ධති පාලනය',
          tactical: 'උපාය විශ්ලේෂණය',
          database: 'දත්ත ප්‍රවේශය',
          map: 'සිතියම් හා මඟපෙන්වීම',
          combat: 'අධ්‍යයන හා ඉලක්ක',
          security: 'සයිබර් ආරක්ෂක පද්ධතිය',
          team: 'කණ්ඩායම් සම්බන්ධීකරණය',
          power: 'සංගීත හා ශබ්ද පාලනය',
        },
        radarTitle: 'උපාය රේඩාර්',
        radarHint: 'උපාංග පරීක්ෂාවට ස්පර්ශ කරන්න',
        statusTitle: 'වත්මන් තත්ත්වය:',
        statusNominal: 'සියලුම පද්ධති සාමාන්‍යයි',
        statusTeam: 'උපාංග සූදානම්',
        statusMission: 'මෙහෙයුම: සක්‍රියයි',
        execute: 'ක්‍රියාත්මක',
        voiceBtn: 'හඬ',
        audioBtn: 'ශබ්ද',
        visionBtn: 'කැමරා',
        briefBtn: 'සාරාංශය',
      },
      studyCorner: {
        title: 'ඉලක්ක හා අධ්‍යයන කලාපය',
        subtitle: 'ඉලක්ක ප්‍රගතිය, විභාග කාල ගණක, අවධාන ශබ්ද, Flashcards සහ දෛනික සැලසුම්.',
        goalsTitle: 'මගේ ඉලක්ක (Goals)',
        addGoalBtn: 'ඉලක්කය එක් කරන්න',
        goalPlaceholder: 'නව ඉලක්කයක් ලියන්න (උදා: A/L ගණිතය A සාමාර්ථයක්)...',
        examTitle: 'විභාග දින ගණකය',
        timerTitle: 'අධ්‍යයන කාල ගණකය',
        motivatorTitle: 'දිරිගැන්වීම (Motivator)',
        dayPlanTitle: 'දෛනික අධ්‍යයන සැලැස්ම',
        flashcardsTitle: 'අධ්‍යයන කලාපය · Flashcards',
        focusSoundTitle: 'අවධාන ශබ්ද (Focus Audio)',
        visionTitle: 'සටහන් ස්කෑනරය (Vision)',
      },
    };
  }

  return {
    nav: {
      command: 'Command',
      vault: 'Vault',
      voice: 'Voice',
      music: 'Music',
      planner: 'Goals & Study',
      security: 'Security Lab',
      devices: 'Devices',
      workspace: 'Workspace',
    },
    hud: {
      subtitle: 'AI ASSISTANT ◆ STRATEGIC CORE',
      online: 'ONLINE',
      standby: 'STANDBY',
      systemsOk: 'SYSTEMS: FULLY OPERATIONAL',
      greetingHello: 'Hello,',
      greetingIam: 'I am GIDEON SUPER.',
      greetingReady: 'Your AI assistant. Ready for your command.',
      modules: {
        system: 'System Control',
        tactical: 'Tactical Analysis',
        database: 'Database Access',
        map: 'Map & Navigation',
        combat: 'Goals & Study Corner',
        security: 'Cyber Security Lab',
        team: 'Team Coordination',
        power: 'Power & Audio Deck',
      },
      radarTitle: 'Tactical Radar',
      radarHint: 'Tap scope to ping devices',
      statusTitle: 'CURRENT STATUS:',
      statusNominal: 'All Systems Nominal',
      statusTeam: 'Team Ready',
      statusMission: 'Mission: Active',
      execute: 'Execute',
      voiceBtn: 'Voice',
      audioBtn: 'Audio',
      visionBtn: 'Vision',
      briefBtn: 'Brief',
    },
    studyCorner: {
      title: 'Goals & Study Corner',
      subtitle: 'Track personal milestones, exam countdowns, focus audio, flashcards, and daily study blocks.',
      goalsTitle: 'Personal Goals Tracker',
      addGoalBtn: 'Add Goal',
      goalPlaceholder: 'Add a goal (e.g., Master Calculus, Finish React App)...',
      examTitle: 'Exam Day Counter',
      timerTitle: 'Exam & Study Timer',
      motivatorTitle: 'Motivator',
      dayPlanTitle: 'Day Plan & Study To-Do List',
      flashcardsTitle: 'Study Corner · Active Recall Flashcards',
      focusSoundTitle: 'Study Corner · Focus Ambient Sound',
      visionTitle: 'Vision & Study Note Scanner',
    },
  };
}
