## ADDED Requirements

### Requirement: The read-only box shows the thread's model and effort

In a read-only thread, the read-only box SHALL show the composer's model and thinking level as chips (`composer-model` and `composer-thinking`), with the same text and look as in a normal thread. The chips SHALL NOT be buttons or menus, also when the desktop offers models. A missing value SHALL show no chip and no placeholder. Each chip SHALL stay on one line and shorten a long text in the middle.

#### Scenario: A read-only worker shows its model and effort without menus

- **WHEN** the app on a simulator is connected to a test desktop that offers models, and opens a worker with the model `anthropic:claude-opus-5-6` and the effort `high`
- **THEN** the app shows the read-only notice, `composer-model` with the text `anthropic:claude-opus-5-6` and `composer-thinking` with the text `high`
- **AND** neither of the two is a button

#### Scenario: A read-only worker without a model and effort shows no chips

- **WHEN** the app on a simulator is connected to the same test desktop, and opens a worker with no model and no effort
- **THEN** the app shows the read-only notice, and neither `composer-model` nor `composer-thinking` exists
