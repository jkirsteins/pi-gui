## ADDED Requirements

### Requirement: The desktop loads a project's models before it sends them to the phone

When the phone asks for a thread's model options or a project's New thread options, and the desktop has not loaded the models of that project or worktree yet, the desktop SHALL load them first and then answer with the full list. A model picked from that list SHALL be accepted. When the load fails, the desktop SHALL still answer, without models. When the models are already loaded, the desktop SHALL answer without a new load.

#### Scenario: The phone lists and picks models of projects the desktop has not opened

- **GIVEN** the running desktop app shows project A, and has not opened project B, which has one thread, or project C since it started
- **AND** the models "scripted" (the default) and "scripted-two" are enabled
- **WHEN** a paired phone opens B's thread and asks for its model options, and asks for the New thread options of C
- **THEN** both answers list "scripted" and "scripted-two"
- **WHEN** the phone sets B's thread to "scripted-two", and starts a thread in C with "scripted-two"
- **THEN** both commands get `ok` true, and the desktop shows "scripted-two" as the model of B's thread
- **AND** the desktop window still shows project A

#### Scenario: A failed load still gets an answer, and loaded models are not loaded again

- **GIVEN** a phone view with a fake host whose model load fails, and a project with one thread and no loaded models
- **WHEN** the phone asks for the thread's model options and for the project's New thread options
- **THEN** the host is asked to load that project's models for each request
- **AND** the phone gets one answer to each request, with the thinking levels and no models
- **WHEN** the project's models are loaded and the phone asks for both again
- **THEN** both answers list the models, and the host is not asked to load again
