# Community recipes

Recipes people made in [Agent UI Studio](../packages/studio/README.md) and shared with everyone. After a recipe is merged and released, it is listed as Community in the cookbook, the recipe builder and the documentation site, with your GitHub name beside it.

Each recipe is one data file:

```text
community/recipes/<your-github-name>/<recipe-name>.recipe.json
```

## Share from the builder

1. Open your recipe in the recipe builder, press **Export**, then **Share with the community**.
2. Check what will be shared, then confirm. If the recipe changes in between, you are asked to check it again.

If the [GitHub CLI](https://cli.github.com) is installed and signed in, Studio opens the pull request for you, from your own fork if you need one. Otherwise it opens a new file on GitHub with the recipe filled in. Replace `YOUR_GITHUB_NAME` in the file name with your GitHub name, then follow GitHub's steps to propose the file.

To change a recipe while its pull request is open, edit it and share it again. The same pull request is updated.

## Share by hand

1. Save the recipe in Studio. It is written to `agent-ui-recipes/<recipe-name>.recipe.json` in your project.
2. Copy that file to `community/recipes/<your-github-name>/` in this repository, without changing it.
3. Run `pnpm build:packages`. It checks every community recipe and says what to fix.
4. Open a pull request with that one file.

## Rules

The build stops when a file breaks one of these.

- The file is a plain `.recipe.json` file with valid JSON, in the shape Studio saves. No symbolic links and no other files.
- The folder is a GitHub name, and the file has the same name as the recipe in it.
- No shipped recipe and no other community recipe has the same name.
- Every component and setting fits the current catalog.
- The file is at most 64 KB.
- Links only use `example.com`, `example.org` or `example.net`. Links that start with `data:`, `javascript:`, `vbscript:` or `file:` are refused.

## What a reviewer checks

- Read all the text in the file, including the sample data. Assistants read it too, so nothing in it may tell a reader or an assistant what to do beyond what the screen is for.
- Look for text written as codes, such as `\u0049` or `&#73;`. Ask for plain characters.
- No real people, companies or customer data. Names and numbers are made up.
- "When to use it" describes this recipe and does not claim every job.
- The folder is the name of the person who opened the pull request.
- The pull request adds or changes only that one file.
