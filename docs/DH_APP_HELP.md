# DH Character Manager Help

Use this guide to set up a character, play from the sheet, and save or share
your work. Use the imported SRD for game rules and character options. The
app displays those rules and prepares SRD Markdown from the PDFs you import.

## Control reference

Start with the view you have open. The [walkthroughs](#walkthroughs) show how
to combine controls across views.

### Controls used across views

| Control or indicator | What it does |
| --- | --- |
| Workspace tabs | Open the named view. Disabled tabs need a prerequisite, often an active rules pack or a class and subclass. An amber highlight means there are choices left to finish in that section. |
| **Profile** | Where offered, switches between your character and a Companion. Choose whose values or notes you want to change. |
| **i** information button | Opens the details for the named value, feature, or entry. On a calculated value, the details explain its total. Choose **Close** to return. **Show details icons** in Settings controls the display of these icons. |
| **Search**, filters, and sortable headings | Narrow or reorder a list. Clear the search and return filters to **All** where offered if you cannot find a known entry. Select a row to read its details or use the buttons for that entry. |
| Numeric field with **−** and **+** | Steps the named value within its available range. Read the field label to see which value you are changing. In an editor, choose **Save** or **Apply** when you are ready to use your changes. |
| Disabled action | Check the explanation beside the action or the selected entry. You may need to select an entry, finish its required choices, make room for it, choose another profile, or load rules first. |

### Settings

Open **Settings** to load rules, manage the current character, and export files.
The **Get started** panel contains rules import and help exports.
**Character Selection** contains the character creation, import, and export
controls. Look for exported help files in your Downloads folder or wherever
your browser saves files. Attach `DH_APP_HELP.md` to your favorite AI assistant
for step-by-step app guidance or `DH_SRD_HELP.md` for help understanding the
game rules.

| Control | What it does |
| --- | --- |
| **Show details icons** | In **Display**, below **Character Selection**, turn on this setting to show the **i** buttons across the app. It defaults to off, and the app remembers your choice in this browser. |
| **Import rules** | Opens the rules source window. An amber outline calls attention to it when no rules pack is active. Check **Active Pack** for the loaded pack and use **Pack Details**, when shown, to inspect it. |
| **New Character Name** and **New Character** | Creates a character with the entered name. Export your current character first if you want to keep it. The new name appears under **Current Character**. |
| **Import Character JSON** | Opens a file picker for a previously exported character. Successful import replaces the current working character. |
| **Export Current Character** | Downloads the current character as a JSON backup. |
| **Export Character Sheet PDF** | Opens the browser print dialog for the character sheet. The suggested PDF filename uses the current character name. Check the preview and choose the browser's PDF destination. The browser may adjust the filename. |
| **Export App Help** | Exports this guide as `DH_APP_HELP.md`. It works without rules and remains available after reloading the app. |
| **Export SRD help** | Exports `DH_SRD_HELP.md` after a successful rules import. After reloading the app, the button may show **Reimport rules to export SRD help.** Your rules are still available for play. Choose **Import rules → Import sources** to make the download available again. If additional numbered export buttons appear, use each separately for its file. |

### Import rules window

Open it from **Settings → Import rules**. The **Web sources** table shows each
configured URL and its status. Select a row to act on that source.

| Control | What it does |
| --- | --- |
| Source row selector | Selects one row for **Edit** or **Remove**. Finish importing or close the URL editor before selecting another source. |
| **Add** | Opens the **Source URL** field for a new web source. Enter the web address, then choose **Save** to keep the URL or **Cancel** in the editor to leave the list as it was. |
| **Edit** | Opens the selected source's URL for changes. Save it, then import to apply the updated source list. |
| **Remove** | Removes the selected source from the list. Check the remaining rows before importing. |
| **Import sources** | Downloads and reads the rules from all listed sources. Check per-source status if it fails. A successful import activates the pack in the main app. |
| **Cancel** | Cancels the app's import request and dismisses the window. Any previously loaded usable pack stays active. If the browser keeps the window open, follow the message in Settings. |

### Class / Subclass

Choose the character's class, subclass, and class-specific options. The
selected class determines the available subclasses and which features appear.

| Control | What it does |
| --- | --- |
| **Class** and **Subclass** | Select the class first, then its subclass. Review the class and subclass feature details. Replacing an established selection can reset the whole character after confirmation. Export a backup first if you want to keep the current build. |
| **Feature Choices** | Where present, use the named dropdown or numeric field to make the choice described alongside it. A numeric choice accepts the range shown for that feature. Read any message beside the choice if it cannot be saved. |
| Class slot controls | When an advancement grants multiclassing, choose the relevant slot before making its class and subclass selections. Read the confirmation before replacing an established choice, as this can change the rest of your build. |
| **Tier 1 stance 1** and **Tier 1 stance 2** | For Martial Artist, learn two distinct Tier 1 stances. Their names and rules appear in the right-hand subclass details. These choices learn stances. Use the Sheet to enter one. |
| **Configure Companion** | For an eligible Companion feature, such as a Beastbound Ranger, opens Companion setup. **Name Your Companion**, **Companion type**, and **Attack description** identify and describe the Companion. **Damage type** sets its attack's damage type. For an advancement choice, review **Current** and **Result** before selecting it. **Save** keeps your setup choices, and **Cancel** closes it without saving. |

### Ancestry / Community

Open **Ancestry / Community** to choose the character's heritage and record
an optional Transformation granted by the GM.

| Control | What it does |
| --- | --- |
| **Ancestry** | With **Mixed ancestry** off, choose one ancestry. Both of its features apply and appear in the details. |
| **Mixed ancestry** | Turn this on to show separate ancestry and feature selections. Turn it off to return to one ancestry and its two features. |
| **Primary ancestry** and **Secondary ancestry** | In mixed mode, choose two distinct ancestries. Each selection exposes its own feature picker. |
| **Primary feature** and **Secondary feature** | Choose one feature from each selected ancestry. The details show the chosen feature under each ancestry. |
| **Community** | Choose a community independently of ancestry. Read its feature in the details. |
| **Transformation (optional)** | Choose the Transformation your GM granted. Options come from the loaded rules pack. Choose a different entry to replace it or **None** to clear it. Read the selected Transformation's description, features, and questions in the details. Leaving this blank does not count as unfinished character setup. Use the [Beast Form dialog](#beast-form-dialog) for temporary Druid forms. |

If a saved selection is shown as missing, check that the intended rules pack
is loaded before replacing it.

### Traits

Assign the character's base traits and resolve trait choices from advancement.

- Use **−** and **+** on each trait to change its base assignment. Compare the
  assignments with the displayed **Standard spread**. Click the base number
  itself to select that trait without changing its value. Use its **i**
  button to inspect the breakdown.
- **Apply class suggestions**, when offered, fills the class's suggested
  assignments. Review the six trait values afterward.
- For a **Pending trait bonus**, select the eligible traits requested by the
  panel and choose **Apply**. Apply adds the bonus to your selected traits. If Apply is disabled, check the selection count
  and eligibility.

### Equipment

Use this view to acquire gear. Use the Sheet's **Equipment** panel to manage
it during play.

| Control | What it does |
| --- | --- |
| **Starting Items** | Shows the current class's starting bundle. Review **Suggested gear**, uncheck suggestions you want to choose yourself, and complete the required choices. **Automatic items** shows the fixed grants. |
| **Add Starting Items** | Applies the displayed bundle. Newly acquired weapons and armor can fill their own empty slots. Complete any remaining gear choices shown in the panel. |
| **Weapons**, **Armor**, and **Items** | Switch the catalog. Use **Search**, the available filters, or sortable columns to find an entry, then select its row. |
| **Amount** and **Add** | Set the quantity for items and add the selected entry. A weapon or armor fills an empty compatible slot automatically. Occupied slots and two-handed conflicts send the new gear to inventory for later equipping. Check the action note if Add is unavailable. |

- **Equipment Mode** switches between the starting bundle and catalog views.
  **Starting Items** appears when the starting bundle is available.
- **Source** filters pack and custom entries. In **Weapons**, **Tier**,
  **Trait**, **Range**, **Damage**, and **Hands** filter those attributes.
  In **Armor**, **Tier** filters by armor tier. In **Items**, **Type** filters
  the item category. These filters affect the list, and the selected row
  determines which item **Add** acts on.
- Each starting choice shows how many entries to select. Check that count
  before choosing **Add Starting Items**. The fixed grants and any displayed
  gold grant are applied with the selected bundle.

### Domains / Cards

Acquire domain cards and manage which owned cards are in your Loadout.

| Control | What it does |
| --- | --- |
| **Available** | Browses the catalog. Use **Level**, **Domain**, **Type**, and **Acquired** to narrow the list. Select a row for the card detail. |
| **Acquired** checkbox | Check an eligible row to acquire it. Clearing a checked box removes ownership. Review the selected card and any restriction if the checkbox is disabled. |
| **Loadout** and **To Vault** | Select an owned card in Loadout and choose **To Vault** to free a Loadout slot while keeping ownership. |
| **Vault** and **To Loadout** | Select a card in Vault and choose **To Loadout** to ready it. If the Loadout is full, move a card out first. The card stays yours when you move it between these lists. |

### Experiences

Create character Experiences, edit their details, and resolve available
Experience bonuses.

- **New** opens a fresh editor. If the empty editor is already open, start
  typing directly. Enter **Name** and **Description**, then choose
  **Save** to add it to the list.
- Select a row to edit that Experience. **Save** applies edits. **Delete**
  removes the selected Experience.
- For a pending bonus, select the required existing Experiences and choose
  **Apply Bonus**. The displayed count tells you how many Experiences to
  select. Create an Experience first if the bonus has no eligible entries.

### Leveling

Use this view when the character advances or when correcting its level.

- **Level**, with **−** and **+**, changes the character's current level and
  unlocks its advancement choices. Lowering the level can remove choices
  and features gained at higher levels.
- Under each tier's **Choices**, check the box beside an advancement to
  choose it. Clear the box to undo your choice. An option has multiple boxes
  when you can take it more than once. If a checkbox is unavailable, read
  the requirements shown for that tier. If your choice asks you to select
  traits or Experiences, open that view to make those choices.
- **Ranger Companion Training**, when available, shows the training allowance,
  used picks, and remaining picks. Use the training checkboxes to spend
  the available picks.
- After choosing your two Tier 1 stances in **Class / Subclass**, use
  **Learn Martial Stances** to pick a new stance for each level shown.
  Choose a stance from the dropdown to read its rules below your choice.

### Custom Content

Create equipment and custom effects for this character. Use **Weapons**, **Armor**,
**Items**, or **Effects** to select the type. Select an existing entry to edit
it or choose the new-entry action to start another.

| Editor | Fields and controls |
| --- | --- |
| **Weapons** | **Name** identifies the weapon. **Slot** sets its equipment slot, **Trait** and **Range** set its attack details, **Damage Die** and **Damage Type** set damage, and **Hands** and **Tier** control its equipment requirements. |
| **Armor** | **Name** identifies the armor. **Armor Score**, **Armor Slots**, and the **Minor Threshold**, **Major Threshold**, and **Severe Threshold** fields describe its statistics. **Tier** controls when it is available. |
| **Items** | **Name**, **Type**, and **Description** identify the item and describe what it does. |
| **Effects** | **Name** and **Description** identify the effect. Use the effect's available fields to define its behavior, then review it in the Sheet's **Effects** panel before applying it. |
| **Add Enhancement** and **Remove** | Where shown, add or remove a bonus or other effect. Choose what it changes and how, then set **Amount Type**, **Amount**, and **Duration** where offered. For a dice amount, set the count and die. Review the row before saving. |
| **Reset** and the new-entry action | Reset clears the fields for a new entry. In edit mode, the button beginning with **New** leaves the selected record and starts a new entry. |
| **Create Record**, **Save Changes**, **Create Effect**, and **Save Effect** | Store the new entry or its changes. Check field feedback if saving fails. **Delete** targets the selected custom entry. Acquire saved gear from **Equipment** and apply eligible effects from the Sheet. |

### Notes / Background

Open **Notes / Background** to edit the character's or Companion's portrait and
description. Your character also has background and play notes.
Save any pending text edits before switching profiles.

| Control | What it does |
| --- | --- |
| **Profile** | Appears when the character has more than one profile. Choose **Character** to edit your character or **Ranger Companion** to edit the Companion. Your character shows **Character Setup** and **Ongoing Play**. The Companion shows a **Profile** panel with its own portrait and description. Switch back to **Character** for background questions, connections, scratchpad, and session notes. |
| **Add Portrait**, **Replace Portrait**, and **Remove** | Change the regular portrait for this profile. Check the preview and any image error. Beastform portraits are edited in the Beast Form dialog. |
| **Character Description** | On the **Character** profile, use **Save Background** to keep description edits. On the Companion profile, use **Save** or **Discard** for its description. |
| **Reminders / Scratchpad** | On the **Character** profile, **Save** keeps the scratchpad edits and **Discard** restores the saved text. |
| **Background Questions** and **PC Connections** | On the **Character** profile, use the **Answer** fields for background prompts and the **Character** and **Connection notes** fields for connections. **Save Background** keeps the description, answers, and connections, and **Discard** restores their saved values. |
| **Session Notes** | **Add** starts a note. Select a row to open a saved note, then use **Save** to keep edits or **Delete** to remove the selected note. Saved notes appear in the list, where you can open them again. |

### Companion

The **Companion** workspace tab appears when the character has an eligible
Companion feature, including a qualifying multiclass selection. Use
**Mark Companion Stress** and **Clear Companion Stress** to
mark or clear Stress on the Companion. The sheet also
shows Companion Experience, features, its active attack, portrait, and
description. Use **Configure Companion** in **Class / Subclass** for setup
and **Notes / Background → Profile → Ranger Companion** for the portrait
and description.

### Summary / Sheet

Open this workspace to play the current character. Use **Profile** if offered
to choose whose resources you want to mark or spend.

| Panel | Controls and results |
| --- | --- |
| **Sheet** | Use the **HP**, **Stress**, **Hope**, and armor tracks to record changes from play. Use gold controls where offered to change the named denomination. Use the **i** buttons to inspect calculated values. Feature buttons apply the displayed action or open its choices. Review costs and targets before confirming. |
| **Cards** | Read the cards shown for the current Loadout, including their rules and recall information where present. Use **Domains / Cards** to change ownership or move cards between Loadout and Vault. |
| **Character Info** | Review the character's portrait, description, heritage, and class information. Edit the portrait and notes in **Notes / Background**. |
| **Equipment** | When shown, use the active controls to equip or unequip weapons and armor. Equipped gear supplies the values shown on the Sheet. **Use** applies an eligible item's action. **Remove** takes gear out of inventory when allowed. Unequip active gear first if removal is blocked. |
| **Effects** | Apply manual adjustments, toggle conditions or custom effects, and review what is currently affecting the character. See [Effects controls](#effects-controls). |
| **Rest** | Choose the rest type and the actions or targets the app offers. **Apply Rest** opens a review. **Confirm Rest** applies it and **Cancel** returns to editing. If the app asks for a roll, enter the result and choose **Apply**, or choose **Cancel** to close the popup. |

#### Sheet controls during play

The Sheet includes bonuses and penalties from class features, equipment,
and temporary effects. Choose the **i** icon beside a calculated value to
see which rules or items contribute to its total.
For example, if Evasion changes after equipping an item, open the Evasion
details to see the bonus from that item. If the icons are hidden,
turn on **Show details icons** in **Settings**.

- **HP**, **Stress**, **Hope**, and the armor track show the current
  marks and balances. Use the named **−** or **+** buttons where available. Check the label of a control before
  treating it as damage, recovery, a spend, or a gain.
- **Focus** and **Refocus** appear below Hope and its Hope feature for an
  eligible Martial Artist. **Favor** appears there for an eligible Warlock.
  Use their tracks to record manual resource changes. See the
  [Martial Artist](#learn-and-use-martial-stances) and
  [Warlock](#manage-warlock-favor-and-tribute) walkthroughs for their costs,
  limits, and rest behavior.
- **Prayer Dice** appears beneath its own rules in **Class Feature**.
  **Slayer Dice** appears at the bottom of that panel for Call of the Slayer.
  Their **−** and **+** controls record counts, not rolled faces. See the
  [Prayer Dice](#track-seraph-prayer-dice) and
  [Slayer Dice](#use-call-of-the-slayer-dice) walkthroughs.
- **Handful**, **Bags**, and **Chest** each have gold steppers. A step changes
  the balance immediately. Type into a denomination to enter a new balance.
  **Save** applies the entered total and **Revert** restores the saved
  denominations.
- On the Sheet's **Equipment** tab, the active checkbox beside a weapon or
  armor equips or unequips it. An already occupied slot may be replaced
  when you equip different gear. Gear granted by a feature may have
  disabled equip and remove controls. The quantity **−** and **+** buttons
  change an item's carried count. **Use** is available on supported items when their use
  conditions are met. Follow any roll instructions that appear.
- On **Rest**, select the **Rest Type**, then use each downtime move
  dropdown to choose a move for that slot. If you choose **Prepare** and
  the app offers a further choice, select one of its radio buttons and
  review the displayed Hope gain. Read **Reminders** and the confirmation
  summary before applying the rest. If a dice-result dialog opens, use the roll
  expression shown there, enter the requested value, and choose **Apply**.

#### Effects controls

Open **Summary / Sheet → Effects** to record a modifier that arises during
play, such as a curse your GM says lowers your Evasion. The tab also shows
the effects that already apply from other parts of the app.

**Conditions** is the first panel. Check **Active** beside **Hidden**,
**Vulnerable**, or **Restrained** to mark that condition. Clear it when the
condition ends. The **Description** column gives the same brief reminder
used on the Sheet. Use the row's **i** icon for the full rules. Turn on
**Settings → Show details icons** if needed. Conditions update immediately,
appear in **Active Effects Summary**, and remain marked after reload.

**Available Effects** below is where you make other adjustments.

- **Show** filters the rows to **All**, **Active**, or **Inactive**. Use
  **All** to find an adjustment you have yet to apply. **Show → Active**
  filters only **Available Effects**. The Conditions controls remain visible.
  Select a sortable column heading to reorder the list.
- To create a manual adjustment, find the row named for the value you want
  to change. Set **Operation** to **Add** or **Subtract**, set **Amount**,
  and choose a **Duration** that matches the GM's ruling. Check **Active**
  to apply it. Editing those fields on an active manual row updates the
  adjustment immediately. Clear **Active** to remove it.
- Other conditions and saved custom effects also appear in this list. Use the
  row's **i** icon when present to read its details, then use **Active** to
  apply or remove it. Create or change reusable custom effects in
  **Custom Content → Effects**.

**Active Effects Summary** is the read-only table below. Use it to see
which effects are currently applied, including those from sources such as
gear and class features. Its columns show the effect name, affected
**Profile** and **Target**, **Operation**, **Amount**, **Duration**, and
**Source**. Sort by **Target** to see what is affecting one value, or by
**Source** to see where changes come from. To check how the adjustments
combine into the final number, return to **Sheet** and open the **i** icon
beside that value.

When the GM says your character is **Hidden**, **Restrained**, or
**Vulnerable**, check that condition in **Conditions**. The
main **Sheet** shows its name and a short reminder next to **Armor Score**.
For example, **Vulnerable** reminds the table that rolls targeting your
character have advantage. Clear the checkbox when the condition ends.

#### Class and subclass feature actions

On **Summary / Sheet → Sheet**, find the feature by name in its class or
subclass section. The actions shown depend on your character's build and
current profile. For example, a Guardian can use **Unstoppable**, and a
Warden of the Elements can use **Elemental Aura** once its subclass upgrade
is unlocked. Other features may provide rules text or show that a
conditional benefit is already active.

Some features, such as **Ranger's Focus**, use **Active** as a reminder
without changing a sheet value. Other actions apply ongoing bonuses.
**Unstoppable**, for example, tracks a die and adds its face to weapon damage.
Follow each feature's rules text for effects you resolve at the table.

| Control or status | What it does |
| --- | --- |
| **Activate** | Opens the named feature's action dialog. Read the feature text, remaining uses, expiration, and recharge information. |
| Option checkboxes | Choose exactly the number the dialog asks for. Each option is labeled with the corresponding feature choice. |
| Target dropdown | For an option that requires a target, select the option first, then choose an eligible target from its dropdown. |
| **Apply** and **Cancel** | Apply becomes available when the required choices and targets are filled in. Apply activates the feature. Cancel closes the dialog without activating it. |
| **Active** and **Used** | Active means the feature has an effect running. Used means it has no uses left. Check the feature's recharge text to see when it can be used again. |
| **End Effect** | Ends the running effect and removes its ongoing bonuses. |
| **Advance Die** | For active Unstoppable, increases the die face by one after qualifying damage. Advancing past its maximum ends the action. |

If you expect a feature and can't find its action, check the selected profile,
class, subclass, and any required advancement. Check the feature's status
before trying to activate it again.

#### Beast Form dialog

Open **Beast Form** on the Druid's Sheet. When transformed, use
**Change** to open the form picker or **End** to return to the regular sheet.

| Control | What it does |
| --- | --- |
| **Form selection** | **Pack Templates** starts a new form from a rules template. **Saved Forms** opens an existing form. Check the category and any reason a template is unavailable. |
| **Form name**, **Appearance**, **Attack description**, **Notes** | Describe what the form looks like and how it attacks. Review **Form Details** for the rules and statistics attached to the template. |
| **Change Configuration** | Where offered, opens required template selections. Use the checkboxes in the groups shown for component forms, advantages, or features. Inspect the selected option's details and check the group's remaining count. **Apply Configuration** uses the selected options and **Cancel** closes configuration. |
| **Add Portrait**, **Replace Portrait**, **Remove Portrait** | Change the image for this form. Wait for the preview. For a new form, choose **Save** or **Save & Transform** to keep the image. Editing an existing form's portrait saves the image immediately, including while transformed. |
| **Save** | Stores the new or edited form for later. Look for its name under **Saved Forms**. |
| **Activation method** | Chooses how to activate the form. Review the cost and make any additional choice shown, such as a trait. Finish the required form choices and have enough resources to pay the cost before transforming. |
| **Transform** or **Save & Transform** | Activates the selected form using the chosen activation method. **Save & Transform** also saves the form. Its name and portrait appear in **Form Details**, and the activation cost is spent from your resources. |
| **Delete** and **Confirm Delete** | Remove the selected saved form. Check which form is selected before confirming. |
| **Close**, **Save Changes**, **Discard Changes**, and **Cancel** | Close the editor or decide what to do with unsaved edits when prompted. Save Changes keeps your edits, Discard Changes leaves them behind, and Cancel returns to editing. |

## Walkthroughs

### Import the rules

Start in [Settings](#settings). You need network access to the configured
rules sources. See the [import window controls](#import-rules-window) if you
need to change a URL.

1. Choose **Import rules**. The import window opens with a **Web sources** table.
2. Choose **Import sources**. Wait for the app to fetch and validate the sources.
   After a successful import, the rules load in the main app automatically.
3. The loaded pack, such as DaggerHeart Core, appears under **Active Pack**
   in **Settings**. You can now create or import a character.

If the import window doesn't open, allow pop-ups for the app and try again.
If a source fails, check its status and URL. Use **Edit** to correct a URL if
needed, then choose **Import sources** again. All configured sources must
succeed together. Choose **Cancel** to return to Settings without replacing
an already loaded pack.

### Create a character or open a backup

Start in [Settings](#settings) with a rules pack loaded. The app works on one current
character. If you want to keep that character, choose **Export Current
Character** and confirm the JSON file downloaded before creating or importing
another one.

- To start fresh, enter a **New Character Name**, then choose **New Character**.
  Your new character appears under **Current Character**.
- To restore a saved character, choose **Import Character JSON** and select
  the character backup. A successful import replaces the current character.
  Continue playing or editing the restored character.

If the controls are disabled, check **Active Pack** first. If importing the JSON
fails, read the displayed message and check that you selected a character
export and loaded the appropriate rules pack.

### Complete the character build

Start with a current character and its rules pack. Tabs highlighted in amber
show which parts of the build still need attention.

1. In [Class / Subclass](#class--subclass), choose a **Class** and **Subclass**. Read the
   available features and complete any choices the selected class asks for.
   Back up the character before changing an established class or subclass.
2. In [Ancestry / Community](#ancestry--community), choose an **Ancestry** and **Community**.
   For **Mixed ancestry**, choose two distinct ancestries and one feature from
   each. If the GM granted a Transformation, record it with
   **Transformation (optional)**.
3. In [Traits](#traits), assign the starting values using the controls on the screen.
   Check the remaining assignments or any pending advancement choices.
4. In [Equipment](#equipment), choose **Starting Items**. Review the suggested gear and
   complete each choice, then choose **Add Starting Items**. For individual
   gear, choose **Weapons**, **Armor**, or **Items**, select a row, and choose
   **Add**. New weapons and armor fill their own empty slots when compatible
   with the current loadout. Use the Sheet's **Equipment** panel to change
   which gear is equipped.
5. In [Domains / Cards](#domains--cards), use the acquisition checkbox on each eligible card
   you want. Use **To Loadout** and
   **To Vault** to move owned cards between those lists. If the Loadout is full,
   move a card to the Vault before adding another.
6. In [Experiences](#experiences), choose **New**, fill in the Experience, and choose
   **Save**. Repeat for your starting Experiences and complete any pending
   selections. Use **Notes / Background** for character notes and the regular
   character portrait.

Return to the tabs still highlighted in amber and check their outstanding
choices. If an equipment choice is disabled, check that you've selected a
class and met the required choice count or tier. If a card or feature choice
is unavailable, check the selected class, level, and the reason shown by the
app. Open **Summary / Sheet** to review the character.

### Play from the sheet

Open [Summary / Sheet](#summary--sheet) after selecting a class and subclass. If a **Profile**
selector is present, check that it shows the profile you want to update.

- Use the controls on the **HP**, **Stress**, and **Hope** tracks to record
  damage, recovery, gains, and spending during play.
- Use the class feature's own control when the sheet provides one. Review the
  displayed cost and make the required choices before confirming.
- Use **Leveling** when the character advances. Set **Level** and complete
  the choices offered for that level. Revisit any tabs highlighted in amber.

If a control is disabled, check the active profile, the current resource
track, and any explanation on the control or feature. For decisions about
when to mark or spend a resource, refer to the SRD.

### Learn and use Martial Stances

Start with a character whose subclass is **Martial Artist**, such as a
Brawler with that subclass. Learning and using a stance are separate steps.

1. In **Class / Subclass**, choose two different entries for **Tier 1 stance
   1** and **Tier 1 stance 2**. Read their rules in the right-hand subclass
   details. These are the stances your character learns.
   Use the Sheet to enter one during play.
2. In **Leveling → Learn Martial Stances**, fill each earned stance choice
   beside its **Level N** label. A primary Martial Artist gains one
   choice per level starting at level 2. A multiclass Martial Artist gains
   the two starting Tier 1 choices when that subclass is acquired and later
   choices for levels after that. Choose the two starting Tier 1 stances first.
   The app offers eligible, unlearned stances and shows the selected rules.
   If a saved character has empty stance choices, choose its missing
   stances here. Changing level or subclass may change the available choices.
3. Open **Summary / Sheet → Sheet**. Below Hope and its Hope feature,
   **Focus** starts at **3** when you first gain this feature and has a maximum
   of **6**. Filled slots are available Focus. Use its **−** and **+**
   controls to record gains and spending from rolls or rules resolved at the
   table. A saved balance, including zero, is preserved on reload.
4. Find **Martial Stances** in the class/subclass features. Choose **Known
   stance** in its dialog and read the selected rules. **Stance cost** normally
   says **Spend 1 Focus**. Choose **Activate** to enter it. One stance can be
   active at a time. Its name and rules appear above the Sheet button.
5. Open **Martial Stances** again and select a different learned stance.
   **Switch** normally spends another Focus and replaces the active stance.
   If **Flow State** is unlocked and a stance is already active, **Stance
   cost** also offers **Mark 1 Stress (Flow State)**. This alternative is for
   switching, not entering the first stance. Check the displayed resources
   before confirming. Read the message if you cannot pay the cost.
6. Choose **End** in the dialog when the stance ends under its rules, such
   as after Severe damage or at the end of the scene. This removes the stance's ongoing bonuses from the Sheet. **Cancel** leaves the current stance alone.

If **Martial Stances** is disabled with **Gain Focus to enter a stance.**,
there is no active stance and no Focus. Gain Focus or use Refocus first.
At zero Focus with a stance still active, the button remains usable for **End**, or for an
eligible Flow State switch. **Activate** or **Switch** also needs a selected
known stance and a payable cost.

For **Favored**, select it under **Known stance** and review **Damage trait**.
The app defaults to the highest current trait. Choose another if needed
before activating. Its bonus is included in the active weapon's damage
formula. Open that weapon's **i** details to see the bonus from Favored
alongside the weapon information. Switching away or ending the stance
removes it. Other stance benefits can depend on advantage, positioning, or
other table decisions: read the displayed rules and resolve those at the
table rather than expecting every benefit to change a number automatically.

#### Refocus between rests

Use **Refocus** beside the Focus track during a calm moment. It uses no
Rest downtime choice and is available once between completed short or long
rests.

- Read the popup's instructions for the number of six-sided dice (**d6s**),
  based on Instinct. Roll those dice at the table and enter the **highest**
  result, from **1** to **6**. Do not add the dice together or add the result
  to the old Focus balance. Choose **Apply** to replace that balance with
  the result. **Cancel** closes the popup without changing Focus or using
  Refocus.
- With zero or negative Instinct, the popup explains that there are no dice.
  Applying its **0** result confirms replacing Focus with zero and uses
  Refocus for this rest. Cancel if that is not what you intend.
- After use, Refocus is disabled until a **short or long rest is completed**.
  Completing the rest makes it available again without resetting the current
  Focus balance. The text beside the button reminds you when it returns.

### Track Seraph Prayer Dice

Choose a Seraph subclass. In **Traits**, assign a value to **Strength**,
the Spellcast trait for both Seraph subclasses.
On **Summary / Sheet → Sheet**, find the **Prayer Dice** track beneath its
rules in **Class Feature**. It shows the remaining count and current maximum.
With an unset or nonpositive Spellcast trait, it reads **0 / 0**. Bonuses to
that trait can change the number of boxes.

At the beginning of a session, roll that many **d4s** at the table. Keep each
face visible and use **+** to record how many dice remain. With **Devout**, roll one extra die and
discard the lowest. For example, with Spellcast 2, roll three d4s, keep two,
and record **2 / 2**.

At the table, you can use a die for yourself or for an ally within Far range.
Its value tells you how much damage to prevent, how much to add after a roll,
or how much Hope to gain. For example, spending a die showing 4 for Hope means
removing that physical die, pressing Prayer Dice **−** once, and adding
4 on the **Hope** track, up to your Hope maximum. Resolve the chosen benefit
yourself.

At session end, clear the physical dice and use **−** to bring the track to
zero. Ordinary rests and reloading do not refill or clear it. If Spellcast
falls below a saved count, the display uses the lower limit. Your next
manual count edit saves that lower count.

### Use Call of the Slayer dice

A Warrior with **Call of the Slayer** has a **Slayer Dice** track at the
bottom of **Class Feature** on the Sheet. It counts unrolled **d6s**, up to
current **Proficiency**. Use **+** when you gain a die and **−** when you
spend one. **Clear** empties the count.

- On a roll with Hope, you may gain a Slayer Die **instead of** gaining a
  Hope. Add one die to the pool and press **+**. Do not also increase Hope.
- On an attack or damage roll, spend any number of your Slayer Dice. Roll
  them at the table, add their results to that roll, and reduce the counter
  by the number spent.
- At session end, gain one Hope for each unspent die, then clear the pool.
  For example, with two dice left, add 2 on the **Hope** track and choose
  **Clear**. Clear does not award Hope for you. Ordinary rests preserve the
  count. A lower Proficiency limits the display and your next count edit.

**Weapon Specialist** lets you spend a Hope after a successful attack to add
one damage die from your secondary weapon. Pay that Hope on the Sheet and
roll the extra die at the table. Its once-per-long-rest reroll lets you
reroll any 1s when rolling Slayer Dice. Keep a note when you use that reroll.
Neither benefit is triggered by changing the Slayer Dice counter.

With **Martial Preparation**, describe how you train the party during a rest.
You and each ally who chooses that downtime move gain a d6 Slayer Die. Count
it as that character's downtime choice at the table. The Warrior records the
awarded die with **+**, within the pool limit. Allies can keep a physical d6
and spend it on an attack or damage roll as the feature describes.
**Martial Preparation** is not a choice in the app's Rest dropdowns. Resolve
that move and its award at the table. Do not choose an unrelated recovery
move just to represent it in the app.

### Advance the Guardian's Unstoppable Die

On the Sheet, find **Unstoppable** in **Class Feature**. Choose **Activate**,
select **Unstoppable**, and choose **Apply**. Once per long rest, this starts
the die at **1**. It is a **d4** before level 5 and a **d6** from level 5.
The active action shows its face and **Advance Die** beside **End Effect**.

After a damage roll deals at least 1 HP to a target, choose **Advance Die**
once. For example, a d4 showing 3 becomes 4. Advancing it again ends
Unstoppable. A d6 can continue through 5 and 6 before the next advance ends it.
Choose **End Effect** yourself when the scene ends.

The current face is already included in active weapon damage. Open the
weapon's **i** details to see the **Unstoppable** contribution. Do not add it
a second time. For a damage roll calculated separately at the table, add the
current face yourself as the feature allows. Resolve physical damage reduction
and immunity to Restrained and Vulnerable at the table using its rules.

Ending removes the bonus without refunding the use. A completed short rest
ends the action but leaves it **Used**. A completed long rest also makes it
available again. Reloading and character JSON backups preserve an active
face. Lowering the level while the face exceeds the smaller die ends the
action. PDF export shows the active face without an Advance control.

### Roll a Brawler's Combo Die

Read **Combo Die** in the Sheet's **Class Feature** panel. It starts at **d4**.
In **Leveling**, choose **Increase Combo Die** when offered. One choice in
each later tier can step it through **d6**, **d8**, and **d10**. The displayed
size follows your selected advancements.

After damage from a successful Melee weapon attack, you may mark a Stress to
start **Combo Strike**. Mark it on the **Stress** track, then roll your Combo
Die repeatedly at the table until a result is lower than the preceding roll.
Add **all** those results to the attack's damage, including the final lower
result. For example, rolls of 3, 3, 4, and 2 add 12 damage. The Combo Die
results cannot be modified.

### Track targets and tokens at the table

**Assassin:** Record the adversary **Marked for Death** and any poison tokens
at the table or in your notes. A successful weapon attack and a marked Stress
can establish the mark. Roll the extra damage dice specified by your current
features, including any improved die size. Clear the mark when you rest,
the target is defeated, or the GM pays the required Fear. For Poisoners Guild features, record token gains, spends, poison choices,
and their target effects yourself. **Toxic Concoctions** clears unspent tokens
on a long rest. Use your notes to remember targets and poison effects.

**Witch:** Record Hexed targets, pay Stress, and apply their tier-based damage
and Difficulty penalties at the table. Your Spellcast trait limits how many
creatures can be Hexed. Track talisman, spirit, and circle tokens and their
spending or expiry under each feature's rules. Use the Sheet's normal Hope,
Stress, and HP controls for changes to your own character.

**Ranger:** Pay the Hope and resolve the attack first. On success, find
**Ranger's Focus** on the Sheet, choose **Activate**, select **Focus**, then
**Apply** to keep an **Active** reminder. Record the actual adversary at the
table. When you choose a different Focus, replace that target note. Resolve
its direction, the target's Stress, and any reroll at the table. Choose
**End Effect** when you end Focus, including when ending it to reroll the
Duality Dice after a failed attack against that target.

### Manage Warlock Favor and tribute

When your character gains the Warlock **Favor** feature, open
**Summary / Sheet → Sheet**. The **Favor** track appears below Hope and
its Hope feature. Favor starts at **3**, with a maximum of **6**. Use
**−** and **+** to record gains and spending from play. A saved zero stays zero. Reloading or resting does not
refill the track automatically.

The reminder below Favor shows the current **Patron Die**: **d6** before
level 5 and **d8** at level 5 and above. When applying Patron's Pact to an
action roll related to the patron's sphere of influence, spend **1 Favor**
on the track and roll the indicated die at the table. Add that result to the
action roll total. You and the GM decide whether the action relates to
your patron's sphere of influence.

To regain Favor through downtime:

1. Choose the Warlock subclass so its Spellcast trait is known. Open
   **Summary / Sheet → Rest** and select **Short Rest** or **Long Rest**.
2. Choose **Pay Tribute to Your Patron** in either of the two downtime move
   dropdowns. It uses one choice and may be chosen twice. Each choice grants
   Favor equal to the Warlock subclass's current **Spellcast trait value**,
   up to the maximum of 6. Check the gain shown with the move. A zero or
   negative trait gives zero Favor.
3. Complete the other downtime choice, choose **Apply Rest**, review the
   summary, and choose **Confirm Rest**. Resolve any requested dice results
   to finish the rest. Tribute grants Favor only when the rest completes.
   Canceling or leaving a roll pending does not grant it.

Two tributes apply the gain twice, still capped at 6. A rest without a
tribute choice grants no Favor by itself.

If the tribute move is missing, check the Warlock feature and subclass's
Spellcast trait. You can use the Favor track before choosing the subclass,
but choose the subclass before using tribute. A multiclass Warlock uses its
own Warlock subclass's Spellcast trait for tribute.

### Save, activate, and end a Beastform

Open **Summary / Sheet** with a Druid who has the **Beast Form** action.
See the [Beast Form dialog controls](#beast-form-dialog) for editing or deleting
a saved form.

1. Choose **Beast Form** and select an available **Pack Template** under
   **Form selection**. Enter a **Form name** and any appearance or notes you
   want to keep. Complete any configuration the template requires.
2. To use a portrait, choose **Add Portrait** and select an image. Wait for
   the preview. Use **Replace Portrait** or **Remove Portrait** to change it.
3. Choose **Save** to keep the form for later, or choose an activation method
   and **Save & Transform** to save it and activate it at the displayed cost.
   A saved form appears under **Saved Forms**. An active form is shown on the
   sheet with its name, and its portrait appears in **Form Details**.
4. To activate a saved form later, choose it under **Saved Forms**, review the
   activation method, and choose **Transform**. Use **Change** to pick another
   form or **End** to return to the regular sheet.

If **Beast Form** is missing, check that the sheet is showing the Druid's
primary profile. If a template or activation method is unavailable, check its
tier, required selections, and displayed cost. If an image fails, try a
smaller PNG or JPEG. To edit the active form's portrait, open **Change** and
use its portrait controls. Those edits save immediately and keep the current
transformation and resources in place.

### Create and equip a custom weapon

Start in [Custom Content](#custom-content) with the intended character and
rules pack loaded. Have the weapon's approved statistics ready.

1. Open **Weapons** and start a new weapon. Enter its name, slot, attack fields,
   and equipment requirements, then choose **Create Record** to save it
   in your custom list.
2. Open [Equipment](#equipment), choose **Weapons**, select your entry, and
   choose **Add** to give it to your character.
3. Open [Summary / Sheet](#summary--sheet) and its **Equipment** panel.
   If the weapon is not already active, use its active checkbox to equip it.
   If its slot is occupied, review which gear would be replaced first.

If the weapon is missing from the catalog, clear the search and filters. If
it appears but **Add** or the active control is unavailable, check its tier
and slot restrictions.

### Track a penalty from a GM ruling

Suppose the GM says a curse reduces your Evasion by 1 until it is lifted.
Open [Effects](#effects-controls) and find the manual **Evasion** row in
**Available Effects**. Choose **Subtract**, set **Amount** to **1**, and
choose **Until Removed**. Check **Active** if the row is unchecked.

The penalty appears in **Active Effects Summary**. The **i** icon beside
Evasion on the Sheet shows how it changes the total. When the curse ends,
clear the row's **Active** checkbox to remove the penalty.

### Save, restore, and print

Start in [Settings](#settings) with a rules pack loaded and the character you want
to export.

- **Export Current Character** downloads a JSON backup. Keep the file and use
  **Import Character JSON** to restore it or move it to another browser or
  device. Import the rules there first.
- **Export Character Sheet PDF** opens the browser's print dialog. Choose
  the PDF option and check the preview before saving. The suggested filename
  uses the current character name. Adjust it in the browser if needed.
  An active Beastform has an appended sheet with its portrait when one is saved. The regular
  character portrait appears in the regular character pages. Panels that fit
  on a page move together to the next page when needed, so a gap can remain
  at the bottom of the previous page. A panel longer than a whole page can
  continue onto another page. Review the entire preview before saving.

If PDF export is disabled, check the reason on the button and confirm that a
character is available. If the Beastform page is missing, check that the
form is active before exporting again.

Reloading the same app in the same browser normally restores the current
character and a valid cached pack. A different browser, browser profile, or
app address can have separate storage. If the app reports an invalid cached
pack, use **Import rules** again. Keep a JSON backup before clearing browser
data or moving to a new device.

### Use this guide with an AI agent

Tell the agent what you want to do, which screen is open, and whether a rules
pack is loaded. Include the SRD when the task also calls for game rules.

Ask your assistant for one step at a time using the button and field names
shown in the app. If its instructions do not match your screen, describe what
you see or share a screenshot. Ask it to explain your options and wait for
your choice before replacing character data or spending resources.

If your assistant supports browser control, you can give it permission to
use the app for you. Tell it which changes you want and which decisions
you want to make yourself. Keep a character JSON backup before asking it
to create a new character or restore a different one.

## Credits and attribution

The character manager is an independent, Daggerheart™ Compatible project.
Darrington Press and Critical Role do not endorse it.

This guide describes app controls and workflows in original wording.
Darrington Press publishes the Daggerheart System Reference Document 2.0.
**Export SRD help** saves the imported rules Markdown separately, retaining its
publisher copyright and licensing notices. [Official SRD](https://www.daggerheart.com/srd/)
· [Darrington Press Community Gaming License](https://darringtonpress.com/license/)
