// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT license.

import * as assert from "assert";
import * as vscode from "vscode";
import { Commands, ContainerNode, contextManager, DataNode, DependencyExplorer, FileNode, FolderNode,
    INodeData, Jdtls, languageServerApiManager, NodeKind, PackageNode, PackageRootNode, PrimaryTypeNode, ProjectNode } from "../../extension.bundle";
import { fsPath, printNodes, setupTestEnv, Uris } from "../shared";

// Java extension 1.59 prefixes Maven project names with the group ID.
const EXPECTED_MAVEN_PROJECT_NAMES = ["my-app", "com.mycompany.app-my-app"];

// tslint:disable: only-arrow-functions
suite("Maven Project View Tests", () => {

    suiteSetup(async () => {
        await setupTestEnv();
        await languageServerApiManager.ready();
    });

    test("Can node render correctly in hierarchical view", async function() {
        await vscode.workspace.getConfiguration("java.dependency").update("packagePresentation", "hierarchical");
        await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_CHANGETOHIERARCHICALPACKAGEVIEW);
        await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_REFRESH);
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const roots = await explorer.dataProvider.getChildren();
        assert.equal(roots?.length, 1, "Number of root node should be 1");
        const projectNode = roots![0] as ProjectNode;
        assert.ok(EXPECTED_MAVEN_PROJECT_NAMES.includes(projectNode.name),
            `Unexpected Maven project name: "${projectNode.name}"`);

        const projectChildren = await projectNode.getChildren();
        assert.ok(!!projectChildren.find((c: DataNode) => c.name === "pom.xml"));
        assert.ok(!!projectChildren.find((c: DataNode) => c.name === ".vscode"));
        assert.ok(projectChildren.length >= 8, `Number of children should be at least 8, but was ${projectChildren.length}.\n${printNodes(projectChildren)}`);
        const mainPackage = projectChildren.find((c: DataNode) => c.name === "src/main/java") as PackageRootNode;
        assert.ok(mainPackage, "Should have src/main/java package root");
        assert.equal(mainPackage.name, "src/main/java", "Package name should be \"src/main/java\"");

        const mainSourceSetChildren = await mainPackage.getChildren();
        assert.equal(mainSourceSetChildren.length, 2, "Number of primary subpackages should be 2");
        const primarySubPackage = mainSourceSetChildren[0] as DataNode;
        assert.equal(primarySubPackage.name, "com.mycompany", "Name of primary subpackage should be \"com.mycompany\"");

        const moduleInfo = mainSourceSetChildren[1] as DataNode;
        assert.equal(moduleInfo.name, "module-info.java");

        const secondarySubPackages = await primarySubPackage.getChildren();
        assert.equal(secondarySubPackages.length, 2, "Number of secondary subpackages should be 1");
        const firstSecondarySubPackage = secondarySubPackages[0] as PackageNode;
        const secondSecondarySubPackage = secondarySubPackages[1] as PackageNode;
        assert.equal(firstSecondarySubPackage.nodeData.displayName, "app", "Name of first secondary subpackage should be \"app\"");
        assert.equal(secondSecondarySubPackage.nodeData.displayName, "app1", "Name of first secondary subpackage should be \"app1\"");

        // validate innermost layer nodes
        const classes = await firstSecondarySubPackage.getChildren();
        assert.equal(classes.length, 4, "Number of main classes of first package should be 4");
        const firstClass = classes[0] as PrimaryTypeNode;
        const secondClass = classes[1] as PrimaryTypeNode;
        const thirdClass = classes[2] as PrimaryTypeNode;
        assert.equal(firstClass.name, "App", "Name of first class should be \"App\"");
        assert.equal(secondClass.name, "AppToDelete", "Name of second class should be \"AppToDelete\"");
        assert.equal(thirdClass.name, "AppToRename", "Name of third class should be \"AppToRename\"");
        assert.equal((classes[3] as DataNode).name, "package-info.java");
    });

    test("Can node render correctly in flat view", async function() {
        await vscode.workspace.getConfiguration("java.dependency").update("packagePresentation", "flat");
        await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_CHANGETOFLATPACKAGEVIEW);
        await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_REFRESH);
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        // validate root nodes
        const roots = await explorer.dataProvider.getChildren();
        assert.equal(roots?.length, 1, "Number of root node should be 1");
        const projectNode = roots![0] as ProjectNode;
        assert.ok(EXPECTED_MAVEN_PROJECT_NAMES.includes(projectNode.name),
            `Unexpected Maven project name: "${projectNode.name}"`);
        const projectTreeItem: vscode.TreeItem = await projectNode.getTreeItem();
        assert.ok(projectTreeItem.resourceUri !== undefined, "Project tree item should have resourceUri");

        // validate package root/dependency nodes
        const projectChildren = await projectNode.getChildren();
        assert.ok(!!projectChildren.find((c: DataNode) => c.name === "pom.xml"));
        assert.ok(!!projectChildren.find((c: DataNode) => c.name === ".vscode"));
        const mainPackage = projectChildren.find((c: DataNode) => c.name === "src/main/java") as PackageRootNode;
        const testPackage = projectChildren.find((c: DataNode) => c.name === "src/test/java") as PackageRootNode;
        assert.ok(mainPackage, "Should have src/main/java package root");
        assert.ok(testPackage, "Should have src/test/java package root");
        const systemLibrary = projectChildren.find((c: DataNode) => c.name.startsWith("JRE System Library")) as ContainerNode;
        const mavenDependency = projectChildren.find((c: DataNode) => c.name === "Maven Dependencies") as ContainerNode;
        // only match prefix of system library since JDK version may differ
        assert.ok(systemLibrary, "Should have JRE System Library container");
        assert.ok(mavenDependency, "Should have Maven Dependencies container");

        // validate package nodes
        const mainSourceSetChildren = await mainPackage.getChildren();
        assert.equal(mainSourceSetChildren.length, 3, "Number of main source set children should be 3");

        const firstMainSubPackage = mainSourceSetChildren[0] as DataNode;
        assert.equal(firstMainSubPackage.name, "com.mycompany.app", "Name of first main subpackage should be \"com.mycompany.app\"");

        const secondMainSubPackage = mainSourceSetChildren[1] as DataNode;
        assert.equal(secondMainSubPackage.name, "com.mycompany.app1", "Name of second main subpackage should be \"com.mycompany.app1\"");

        const moduleInfo = mainSourceSetChildren[2] as DataNode;
        assert.equal(moduleInfo.name, "module-info.java");

        const testSourceSetChildren = await testPackage.getChildren();
        assert.equal(testSourceSetChildren.length, 1, "Number of test sub packages should be 1");
        const testSubPackage = testSourceSetChildren[0] as PackageNode;


        assert.equal(testSubPackage.name, "com.mycompany.app", "Name of test subpackage should be \"com.mycompany.app\"");

        // validate innermost layer nodes
        const mainClasses = await firstMainSubPackage.getChildren();
        const testClasses = await testSubPackage.getChildren();
        assert.equal(mainClasses.length, 4, "Number of main classes of first package should be 4");
        assert.equal(testClasses.length, 1, "Number of test classes should be 1");
        const firstMainClass = mainClasses[0] as PrimaryTypeNode;
        const secondMainClass = mainClasses[1] as PrimaryTypeNode;
        const thirdMainClass = mainClasses[2] as PrimaryTypeNode;
        const testClass = testClasses[0] as PrimaryTypeNode;
        assert.equal(firstMainClass.name, "App", "Name of first class should be \"App\"");
        assert.equal(secondMainClass.name, "AppToDelete", "Name of second class should be \"AppToDelete\"");
        assert.equal(thirdMainClass.name, "AppToRename", "Name of third class should be \"AppToRename\"");
        assert.equal((mainClasses[3] as DataNode).name, "package-info.java");
        assert.equal(testClass.name, "AppTest", "Name of test class should be \"AppTest\"");
    });

    test("Can node have correct uri", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const packageRoots = await projectNode.getChildren();
        const mainPackage = packageRoots.find((c: DataNode) => c.name === "src/main/java") as PackageRootNode;
        const testPackage = packageRoots.find((c: DataNode) => c.name === "src/test/java") as PackageRootNode;
        assert.ok(mainPackage, "Should have src/main/java");
        assert.ok(testPackage, "Should have src/test/java");
        const mainSubPackage = (await mainPackage.getChildren())[0] as PackageNode;
        const testSubPackage = (await testPackage.getChildren())[0] as PackageNode;
        const mainClass = (await mainSubPackage.getChildren())[0] as PrimaryTypeNode;
        const testClass = (await testSubPackage.getChildren())[0] as PrimaryTypeNode;

        assert.equal(fsPath(projectNode), Uris.MAVEN_PROJECT_NODE, "Project uri incorrect");
        assert.equal(fsPath(mainPackage), Uris.MAVEN_MAIN_PACKAGE, "Main root package uri incorrect");
        assert.equal(fsPath(testPackage), Uris.MAVEN_TEST_PACKAGE, "Test root package uri incorrect");
        assert.equal(fsPath(mainSubPackage), Uris.MAVEN_MAIN_SUBPACKAGE, "Main subpackage uri incorrect");
        assert.equal(fsPath(testSubPackage), Uris.MAVEN_TEST_SUBPACKAGE, "Test subpackage uri incorrect");
        assert.equal(fsPath(mainClass), Uris.MAVEN_MAIN_CLASS, "Main class uri incorrect");
        assert.equal(fsPath(testClass), Uris.MAVEN_TEST_CLASS, "Test class uri incorrect");
    });

    // TODO: ignored until we convert the project into ESM
    // See: https://gist.github.com/sindresorhus/a39789f98801d908bbc7ff3ecc99d99c
    // test("Can execute command java.view.package.copyFilePath correctly", async function() {
    //     const explorer = DependencyExplorer.getInstance(contextManager.context);

    //     const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
    //     const packageRoots = await projectNode.getChildren();
    //     const mainPackage = packageRoots[0] as PackageRootNode;
    //     const mainSubPackage = (await mainPackage.getChildren())[0] as PackageNode;
    //     const mainClass = (await mainSubPackage.getChildren())[0] as PrimaryTypeNode;

    //     await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_COPY_FILE_PATH, mainClass);
    //     await sleep(1000);
    //     const content = await clipboard.read();
    //     const contentUri = vscode.Uri.file(content);
    //     const dataUri = mainClass.nodeData.uri;
    //     assert.ok(dataUri, `Class node should have correct uri`);
    //     const expectedUri = vscode.Uri.parse(dataUri!);
    //     assert.equal(contentUri.fsPath, expectedUri.fsPath, `File path should be copied correctly`);
    // });
    // test("Can execute command java.view.package.copyRelativeFilePath correctly", async function() {
    //     const explorer = DependencyExplorer.getInstance(contextManager.context);

    //     const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
    //     const packageRoots = await projectNode.getChildren();
    //     const mainPackage = packageRoots[0] as PackageRootNode;
    //     const mainSubPackage = (await mainPackage.getChildren())[0] as PackageNode;
    //     const mainClass = (await mainSubPackage.getChildren())[0] as PrimaryTypeNode;

    //     await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_COPY_RELATIVE_FILE_PATH, mainClass);
    //     await sleep(1000);
    //     const content = await clipboard.read();
    //     const dataUri = mainClass.nodeData.uri;
    //     assert.ok(dataUri, `Class node should have correct uri`);
    //     const expectedUri = vscode.Uri.parse(dataUri!);
    //     const workspaceFolders = vscode.workspace.workspaceFolders;
    //     assert.ok(workspaceFolders, `There should be valid workspace folders`);
    //     const relativePath = path.relative(workspaceFolders![0].uri.fsPath, expectedUri.fsPath);
    //     assert.equal(content, relativePath, `Relative file path should be copied correctly`);
    // });

    test("Can execute command java.project.list correctly", async function() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        assert.ok(workspaceFolders, `There should be valid workspace folders`);
        const projects = await Jdtls.getProjects(workspaceFolders![0].uri.toString());
        assert.equal(projects?.length, 1, "project's length should be 1");
        assert.ok(EXPECTED_MAVEN_PROJECT_NAMES.includes(projects![0].name),
            `Unexpected Maven project name: "${projects![0].name}"`);
    });

    test("Can execute command java.getPackageData correctly", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const packageRoots = await projectNode.getChildren();
        const mainPackage = packageRoots[0] as PackageRootNode;
        const workspaceFolders = vscode.workspace.workspaceFolders;
        assert.ok(workspaceFolders, `There should be valid workspace folders`);
        const packages = await vscode.commands.executeCommand<INodeData[]>(Commands.EXECUTE_WORKSPACE_COMMAND,
            Commands.JAVA_GETPACKAGEDATA, {
            kind: NodeKind.PackageRoot,
            projectUri: workspaceFolders![0].uri.toString(),
            path: mainPackage.nodeData.name,
            handlerIdentifier: mainPackage.nodeData.handlerIdentifier,
        }) || [];
        assert.equal(packages.length, 3, "packages' length should be 3");
        assert.ok(packages.filter((p) => {
            return !["com.mycompany.app", "com.mycompany.app1", "module-info.java"].includes(p.name);
        }).length === 0);
    });

    test("Can execute command java.resolvePath correctly", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const projectChildren = await projectNode.getChildren();
        const fileNode = projectChildren.find((node: DataNode) => node.nodeData.name === "pom.xml") as FileNode;
        const paths = await vscode.commands.executeCommand<INodeData[]>(Commands.EXECUTE_WORKSPACE_COMMAND,
            Commands.JAVA_RESOLVEPATH, fileNode.nodeData.uri);
        assert.equal(paths?.length, 2, "paths' length should be 2");
        assert.equal(paths![0].name, projectNode.name);
        assert.equal(paths![1].name, fileNode.name);
    });

    test("Can execute command java.project.getMainClasses correctly", async function() {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        assert.ok(workspaceFolders, `There should be valid workspace folders`);
        const mainClasses = await Jdtls.getMainClasses(workspaceFolders![0].uri.toString());
        assert.equal(mainClasses?.length, 1, "mainClasses' length should be 1");
        assert.equal(mainClasses![0].name, "com.mycompany.app.App", "mainClasses[0]'s name should be com.mycompany.app.App");
    });

    test("Can apply 'files.exclude'", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const projectChildren = await projectNode.getChildren();
        assert.ok(!projectChildren.find((node: DataNode) => node.nodeData.name === ".hidden"));
    });

    test("Does not display empty physical ancestors of Java package roots", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);
        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const projectChildren = await projectNode.getChildren();

        assert.ok(!projectChildren.find((node: DataNode) => node.nodeData.name === "src"),
            "The physical src folder should not duplicate Java package roots");

        const resourcesRoot = projectChildren.find((node: DataNode) =>
            node.nodeData.name === "src/main/resources") as PackageRootNode;
        assert.ok(resourcesRoot, "The Maven resources root should remain visible");
        const resourceChildren = await resourcesRoot.getChildren();
        assert.ok(resourceChildren.find((node: DataNode) => node.nodeData.name === "application.yml"),
            "Non-Java files under the resources root should remain visible");
    });

    test("Displays empty non-Java folders next to Java package roots", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);
        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const initialChildren = await projectNode.getChildren();
        const mainSourceRoot = initialChildren.find((node: DataNode) =>
            node.nodeData.name === "src/main/java") as PackageRootNode;
        const srcPath = mainSourceRoot.nodeData.path!.replace(/\/main\/java$/, "");
        const docsUri = vscode.Uri.joinPath(vscode.Uri.file(Uris.MAVEN_PROJECT_NODE), "src", "docs");
        await vscode.workspace.fs.createDirectory(docsUri);

        try {
            await vscode.commands.executeCommand(Commands.EXECUTE_WORKSPACE_COMMAND,
                Commands.JAVA_GETPACKAGEDATA, {
                    kind: NodeKind.Folder,
                    projectUri: projectNode.uri,
                    path: srcPath,
                });
            await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_REFRESH);
            const refreshedProjectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
            const projectChildren = await refreshedProjectNode.getChildren();
            const srcFolder = projectChildren.find((node: DataNode) =>
                node.nodeData.name === "src") as FolderNode;

            assert.ok(srcFolder, "The physical src folder should remain visible when it contains an empty non-Java folder");
            const srcChildren = await srcFolder.getChildren();
            assert.ok(srcChildren.find((node: DataNode) => node.nodeData.name === "docs"),
                "The empty non-Java folder should remain visible");
        } finally {
            await vscode.workspace.fs.delete(docsUri, { recursive: true });
            await vscode.commands.executeCommand(Commands.EXECUTE_WORKSPACE_COMMAND,
                Commands.JAVA_GETPACKAGEDATA, {
                    kind: NodeKind.Folder,
                    projectUri: projectNode.uri,
                    path: srcPath,
                });
            await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_REFRESH);
        }
    });

    test("Can apply 'java.project.explorer.showNonJavaResources'", async function() {
        await vscode.workspace.getConfiguration("java.project.explorer").update(
            "showNonJavaResources",
            false
        );
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const projectNode = (await explorer.dataProvider.getChildren())![0] as ProjectNode;
        const projectChildren = await projectNode.getChildren();
        // When showNonJavaResources is false, non-Java resource nodes (pom.xml, .vscode, .settings, etc.) should be hidden
        assert.ok(!projectChildren.find((c: DataNode) => c.name === "pom.xml"), "pom.xml should be hidden");
        assert.ok(!projectChildren.find((c: DataNode) => c.name === ".vscode"), ".vscode should be hidden");
        assert.ok(!projectChildren.find((c: DataNode) => c.name === ".classpath"), ".classpath should be hidden");
        assert.ok(!projectChildren.find((c: DataNode) => c.name === ".project"), ".project should be hidden");
    });

    test("Can maven dependency nodes display in correct groupId:artifactId:version format", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);

        const roots = await explorer.dataProvider.getChildren();
        const projectNode = roots![0] as ProjectNode;
        const projectChildren = await projectNode.getChildren();
        const mavenDependency = projectChildren.find((c: DataNode) => c.name === "Maven Dependencies") as ContainerNode;
        assert.ok(mavenDependency, "Should have Maven Dependencies container");
        const mavenChildren = await mavenDependency.getChildren();

        assert.equal(mavenChildren[0].getDisplayName(), "org.hamcrest:hamcrest-core:1.3");
        assert.equal(mavenChildren[1].getDisplayName(), "junit:junit:4.13.1");
    });

    test("Does not add duplicate progressive projects for equivalent URIs", async function() {
        const explorer = DependencyExplorer.getInstance(contextManager.context);
        await vscode.commands.executeCommand(Commands.VIEW_PACKAGE_REFRESH);

        const roots = await explorer.dataProvider.getChildren();
        assert.equal(roots?.length, 1, "Number of root nodes should be 1");
        const projectNode = roots![0] as ProjectNode;
        assert.ok(projectNode.uri, "Project node should have a URI");

        const equivalentUri = projectNode.uri!.endsWith("/")
            ? projectNode.uri!.replace(/\/+$/, "")
            : `${projectNode.uri}/`;
        explorer.dataProvider.addProgressiveProjects([equivalentUri]);

        const updatedRoots = await explorer.dataProvider.getChildren();
        assert.equal(updatedRoots?.length, 1, "Equivalent project URIs should be deduplicated");
    });

    teardown(async () => {
        // Restore default settings. Some tests might alter them and others depend on a specific setting.
        // Not resetting to the default settings will also show the file as changed in the source control view.
        await vscode.workspace.getConfiguration("java.project.explorer").update(
            "showNonJavaResources",
            true
        );
        await vscode.workspace.getConfiguration("java.dependency").update("packagePresentation", "flat");
    });
});
