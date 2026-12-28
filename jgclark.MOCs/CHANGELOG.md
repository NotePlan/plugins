# What's Changed in Map of Contents plugin?
For more details see the [plugin's README](https://noteplan.co/plugins/jgclark.MOCs/).

## [0.4.0] - 2026-12-28
### New
- new `matchCount` option for the 'Sort order for results' setting, which lists the notes that contain the search term most often first. This is now the default for new installs; existing users keep their current setting.

### Fixed
- 'Match whole words?' now finds terms at the start or end of a line, or next to punctuation. Previously it only found them with a space on both sides, so many notes were missed.
- search terms can now include special characters (e.g. `C++`) when 'Match whole words?' is on
- refreshing a MOC no longer lists the MOC note in its own results
- notes in @Archive, @Templates and @Trash are now always excluded, as the settings say

### Changed
- the plugin now has an icon, rather than an emoji in its name
- removed the **/MOC: update plugin settings** command

## [0.3.3] - 2025-09-22
- rebuild to use more advanced folder picker
- adds frontmatter to generated MOC (if running NP 3.18.1 or greater)

## [0.3.2] - 2024-12-22
- bump version number to get round a GitHub problem

## [0.3.1] - 2023-06-16
- new command **/MOC: update plugin settings** that allows settings to be changed on iOS/iPadOS.

## [0.3.0] - 2023-06-09
- speeded up generation significantly
- added a refresh button to MOC notes
- now supports Chinese character searches (thanks to report by 黑背衝鋒)

## [0.2.3] - 2022-09-27
### Changed
- Now automatically excludes the special folders (Archive, Templates, Searches) from being included when creating MOCs. The Trash was already excluded.

## [0.2.2] - 2022-08-18
### Changed
- updated to newer logging framework. No functional changes, I think.

## [0.2.1] - 17.7.2022
### Added
- fixed problem with #hashtag and @mention in search terms
- Note: there is an issue in NotePlan with created notes with @ or # in the title: they tend to disappear, which makes the refreshing of MOCs _into the existing MOC_ unreliable.

## [0.2.0] - 13.6.2022
### Added
- new option 'Sort order for results', and now defaults to 'alphabetical', with other options 'createdDate' and 'updatedDate' [requested by @John1]
- new option 'Case insensitive searching?', which defaults to false [suggested by @John1]

### Changed
- now matches search terms on whole words, not parts of words
- now ignores matches in paths of [markdown links](path), as well as in file:/... and https://... URLs [suggested by @John1]

## [0.1.0] - 9.6.2022
Initial release with new command to create Maps of Content (MOCs) **/make MOC**. _I regard this as experimental feature, and I particularly welcome feedback on its usefulness._
