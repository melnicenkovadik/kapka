const { withPodfile } = require("expo/config-plugins");

// WHY: CocoaPods returns command output as raw bytes. When the project lives under a path with
// non-ASCII letters, podspecs that join that output with a UTF-8 path crash. Tag it as UTF-8 once here.
const patch = `require 'cocoapods'
module KapkaUtf8Output
  def execute_command(*args)
    super.dup.force_encoding(Encoding::UTF_8)
  end
end
Pod::Executable.singleton_class.prepend(KapkaUtf8Output)

`;

module.exports = (config) =>
  withPodfile(config, (result) => {
    if (!result.modResults.contents.includes("KapkaUtf8Output")) {
      result.modResults.contents = patch + result.modResults.contents;
    }
    return result;
  });
