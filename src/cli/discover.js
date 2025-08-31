#!/usr/bin/env node

const ConfigManager = require('../config/ConfigManager');
const TaskDiscovery = require('../engines/TaskDiscovery');
const ComplexityScoring = require('../engines/ComplexityScoring');

async function main() {
  const command = process.argv[2];
  
  try {
    const configManager = new ConfigManager();
    const config = await configManager.load();
    
    const taskDiscovery = new TaskDiscovery(config);
    const complexityScoring = new ComplexityScoring(config);
    
    switch (command) {
      case 'scan':
        console.log('Scanning for tasks...');
        await taskDiscovery.initialize();
        const tasks = taskDiscovery.getTaskQueue();
        
        if (tasks.length === 0) {
          console.log('No tasks found');
        } else {
          console.log(`\nFound ${tasks.length} task(s):\n`);
          tasks.forEach((task, i) => {
            const complexity = complexityScoring.calculateComplexity(task);
            console.log(`${i + 1}. ${task.title}`);
            console.log(`   Type: ${task.taskType}`);
            console.log(`   Priority: ${task.priority}`);
            console.log(`   Complexity: Level ${complexity.level} (Score: ${complexity.totalScore})`);
            console.log(`   File: ${task.filePath}`);
            console.log(`   Status: ${task.status}`);
            console.log('');
          });
        }
        
        taskDiscovery.stop();
        break;
        
      case 'analyze':
        const taskFile = process.argv[3];
        if (!taskFile) {
          console.error('Usage: npm run discover analyze <task-file>');
          process.exit(1);
        }
        
        await taskDiscovery.initialize();
        const allTasks = taskDiscovery.getTaskQueue();
        const task = allTasks.find(t => t.filePath.includes(taskFile));
        
        if (!task) {
          console.error(`Task file not found: ${taskFile}`);
          process.exit(1);
        }
        
        const analysis = complexityScoring.calculateComplexity(task);
        const approach = complexityScoring.getRecommendedApproach(analysis);
        
        console.log(`\n=== Task Analysis ===`);
        console.log(`Title: ${task.title}`);
        console.log(`Type: ${task.taskType}`);
        console.log(`Priority: ${task.priority}`);
        console.log(`\nComplexity Analysis:`);
        console.log(`  Total Score: ${analysis.totalScore}`);
        console.log(`  Level: ${analysis.level}`);
        console.log(`\nScore Breakdown:`);
        console.log(`  Implementation Effort: ${Math.round(analysis.breakdown.implementation_effort)}`);
        console.log(`  Risk Level: ${Math.round(analysis.breakdown.risk_level)}`);
        console.log(`  Testing Requirements: ${Math.round(analysis.breakdown.testing_requirements)}`);
        console.log(`  User Impact: ${Math.round(analysis.breakdown.user_impact)}`);
        
        if (analysis.factors.length > 0) {
          console.log(`\nComplexity Factors:`);
          analysis.factors.forEach(factor => console.log(`  - ${factor}`));
        }
        
        console.log(`\nRecommended Approach: ${approach.strategy}`);
        console.log(`Description: ${approach.description}`);
        console.log(`Recommendations:`);
        approach.recommendations.forEach(rec => console.log(`  - ${rec}`));
        
        console.log(`\nApproval Requirements:`);
        if (config.approval_thresholds.auto_implement > analysis.totalScore) {
          console.log('  ✅ Can be auto-implemented');
        } else if (config.approval_thresholds.email_approval > analysis.totalScore) {
          console.log('  📧 Requires email approval');
        } else {
          console.log('  👤 Requires manual approval');
        }
        
        taskDiscovery.stop();
        break;
        
      case 'status':
        await taskDiscovery.initialize();
        const statusTasks = taskDiscovery.getTaskQueue();
        const statusCount = {};
        
        statusTasks.forEach(task => {
          statusCount[task.status] = (statusCount[task.status] || 0) + 1;
        });
        
        console.log('\n=== Task Status Summary ===');
        console.log(`Total tasks: ${statusTasks.length}`);
        console.log('\nBy Status:');
        Object.entries(statusCount).forEach(([status, count]) => {
          console.log(`  ${status}: ${count}`);
        });
        
        taskDiscovery.stop();
        break;
        
      default:
        console.log(`
ADS Task Discovery CLI

Usage:
  npm run discover scan      - Scan and list all discovered tasks
  npm run discover analyze <task-file> - Analyze complexity of specific task
  npm run discover status    - Show task status summary

Examples:
  npm run discover scan
  npm run discover analyze user-auth.md
  npm run discover status
`);
    }
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

main();