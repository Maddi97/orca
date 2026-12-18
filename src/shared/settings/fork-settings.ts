/** Where the Control Panel's top board reads from: off, the connected Jira sites, or a GitHub Project. */
export type ControlPanelExternalBoard = 'none' | 'jira' | 'github-project'
export type ControlPanelBoardId = Exclude<ControlPanelExternalBoard, 'none'> | 'linear' | 'agent'

export type ControlPanelSettings = {
  /** Ticket sources that feed the agent board's To do column, as control-panel source keys. */
  sources?: string[]
  externalBoard?: ControlPanelExternalBoard
  expandedBoards?: ControlPanelBoardId[]
  addedBoards?: Exclude<ControlPanelBoardId, 'agent'>[]
  linearBoardScope?: { workspaceId: string; projectId: string }
  /** JQL for the Jira board; empty shows the issues assigned to you. */
  jiraJql?: string
}

/** Settings that exist only in the Maddi97/orca fork, kept apart so upstream rebases rarely conflict. */
export type ForkSettings = {
  /** The Control Panel page in the sidebar and app rail. Shown unless set to false. */
  showControlPanelButton?: boolean
  controlPanel?: ControlPanelSettings
}
