#!/usr/bin/env node

const ProjectManager = require('../engines/ProjectManager');
const ConfigManager = require('../config/ConfigManager');

async function main() {
  const command = process.argv[2];
  const projectName = process.argv[3];
  
  try {
    const configManager = new ConfigManager();
    const config = await configManager.load();
    
    const projectManager = new ProjectManager(config);
    await projectManager.initialize();
    
    switch (command) {
      case 'list':
        console.log('\n=== Discovered Projects ===');
        const projects = projectManager.getAllProjects();
        
        if (projects.length === 0) {
          console.log('No projects found');
        } else {
          projects.forEach((project, i) => {
            const statusIcon = project.isActive ? '🔹' : project.status === 'ads-ready' ? '✅' : '⚪';
            console.log(`${statusIcon} ${i + 1}. ${project.name}`);
            console.log(`   Path: ${project.path}`);
            console.log(`   Type: ${project.type}`);
            console.log(`   Status: ${project.status}`);
            
            if (project.compatibility) {
              const features = [];
              if (project.compatibility.hasTests) features.push('Tests');
              if (project.compatibility.hasLinting) features.push('Linting');
              if (!project.compatibility.canAutoRun) features.push('No Auto-run');
              if (features.length > 0) {
                console.log(`   Features: ${features.join(', ')}`);
              }
            }
            console.log('');
          });
        }
        break;
        
      case 'analyze':
        if (!projectName) {
          console.error('Usage: npm run project analyze <project-name>');
          process.exit(1);
        }
        
        const compatibility = projectManager.getProjectCompatibility(projectName);
        if (!compatibility) {
          console.error(`Project not found: ${projectName}`);
          process.exit(1);
        }
        
        console.log(`\n=== Project Analysis: ${compatibility.name} ===`);
        console.log(`Type: ${compatibility.type}`);
        console.log(`Status: ${compatibility.status}`);
        console.log(`Can Auto-Implement: ${compatibility.canAutoImplement ? '✅' : '❌'}`);
        console.log(`Has Tests: ${compatibility.hasTests ? '✅' : '❌'}`);
        console.log(`Has Linting: ${compatibility.hasLinting ? '✅' : '❌'}`);
        console.log(`Requires Setup: ${compatibility.requiresSetup ? '⚠️' : '✅'}`);
        
        if (compatibility.buildCommands.length > 0) {
          console.log('\nAvailable Commands:');
          compatibility.buildCommands.forEach(cmd => {
            console.log(`  - ${cmd.name}: ${cmd.command}`);
          });
        }
        
        if (compatibility.specialFeatures.length > 0) {
          console.log('\nSpecial Features:');
          compatibility.specialFeatures.forEach(feature => {
            console.log(`  • ${feature.name}: ${feature.description}`);
            if (feature.limitations) {
              feature.limitations.forEach(limitation => {
                console.log(`    - Limitation: ${limitation}`);
              });
            }
            if (feature.requirements) {
              feature.requirements.forEach(requirement => {
                console.log(`    - Requirement: ${requirement}`);
              });
            }
            if (feature.features) {
              feature.features.forEach(f => {
                console.log(`    - Feature: ${f}`);
              });
            }
          });
        }
        break;
        
      case 'switch':
        if (!projectName) {
          console.error('Usage: npm run project switch <project-name>');
          process.exit(1);
        }
        
        console.log(`Switching to project: ${projectName}`);
        const switchedProject = await projectManager.switchToProject(projectName);
        console.log(`✅ Successfully switched to: ${switchedProject.name}`);
        console.log(`Working directory: ${switchedProject.path}`);
        break;
        
      case 'setup':
        if (!projectName) {
          console.error('Usage: npm run project setup <project-name>');
          process.exit(1);
        }
        
        console.log(`Setting up ADS compatibility for: ${projectName}`);
        const setupSteps = await projectManager.setupProjectForADS(projectName);
        console.log('✅ Setup completed successfully!');
        console.log('\nSteps performed:');
        setupSteps.forEach(step => console.log(`  - ${step}`));
        break;
        
      case 'add':
        const projectPath = process.argv[4];
        if (!projectName || !projectPath) {
          console.error('Usage: npm run project add <project-name> <project-path>');
          process.exit(1);
        }
        
        console.log(`Adding project: ${projectName} at ${projectPath}`);
        const addedProject = await projectManager.addProject(projectName, projectPath);
        console.log(`✅ Successfully added: ${addedProject.name}`);
        console.log(`Type: ${addedProject.type}`);
        break;
        
      case 'current':
        const currentProject = projectManager.getCurrentProject();
        if (currentProject) {
          console.log(`\n=== Current Active Project ===`);
          console.log(`Name: ${currentProject.name}`);
          console.log(`Path: ${currentProject.path}`);
          console.log(`Type: ${currentProject.type}`);
          console.log(`Status: ${currentProject.status}`);
        } else {
          console.log('No active project set');
        }
        break;
        
      case 'folders':
        if (!projectName) {
          console.error('Usage: npm run project folders <project-name>');
          process.exit(1);
        }
        
        const taskFolders = await projectManager.getProjectTaskFolders(projectName);
        console.log(`\n=== Task Folders for ${projectName} ===`);
        Object.entries(taskFolders).forEach(([type, path]) => {
          console.log(`${type}: ${path}`);
        });
        break;
        
      default:
        console.log(`
ADS Project Management CLI

Usage:
  npm run project list                    - List all discovered projects
  npm run project analyze <name>         - Analyze project compatibility
  npm run project switch <name>          - Switch to a project
  npm run project setup <name>           - Set up ADS for a project
  npm run project add <name> <path>      - Add a new project manually
  npm run project current                - Show current active project
  npm run project folders <name>         - Show task folders for project

Examples:
  npm run project list
  npm run project analyze hubitat
  npm run project switch meal-plan
  npm run project setup email-service
  npm run project add my-app ../my-app
`);
    }
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();