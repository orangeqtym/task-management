const fs = require('fs-extra');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

class TaskSlicer {
  constructor(config) {
    this.config = config;
    this.sliceThreshold = config.task_slicing?.threshold || 30; // Complexity score above which to slice
    this.maxSliceDepth = config.task_slicing?.max_depth || 3;
    this.minTaskSize = config.task_slicing?.min_task_size || 5; // Minimum complexity for a task
  }

  async analyzeAndSlice(task, complexityAnalysis) {
    console.log(`Analyzing task for slicing: ${task.title}`);
    
    if (complexityAnalysis.totalScore <= this.sliceThreshold) {
      console.log('Task complexity below slicing threshold - no slicing needed');
      return [task]; // Return original task if not complex enough to slice
    }

    console.log(`Task complexity ${complexityAnalysis.totalScore} exceeds threshold ${this.sliceThreshold} - slicing required`);
    
    const slices = await this.sliceTask(task, complexityAnalysis, 0);
    
    if (slices.length <= 1) {
      console.log('Could not effectively slice task - returning original');
      return [task];
    }

    console.log(`Successfully sliced task into ${slices.length} sub-tasks`);
    return slices;
  }

  async sliceTask(task, complexityAnalysis, depth = 0) {
    if (depth >= this.maxSliceDepth) {
      console.log(`Maximum slice depth ${this.maxSliceDepth} reached`);
      return [task];
    }

    const slices = [];
    const slicingStrategy = this.determineSlicingStrategy(task, complexityAnalysis);

    switch (slicingStrategy) {
      case 'acceptance_criteria':
        return this.sliceByAcceptanceCriteria(task, complexityAnalysis);
      
      case 'component_separation':
        return this.sliceByComponents(task, complexityAnalysis);
      
      case 'layer_separation':
        return this.sliceByLayers(task, complexityAnalysis);
      
      case 'feature_phases':
        return this.sliceByPhases(task, complexityAnalysis);
      
      case 'risk_mitigation':
        return this.sliceByRiskLevel(task, complexityAnalysis);
      
      default:
        return this.sliceGeneric(task, complexityAnalysis);
    }
  }

  determineSlicingStrategy(task, complexityAnalysis) {
    const { factors } = complexityAnalysis;
    const description = (task.description || '').toLowerCase();
    const title = (task.title || '').toLowerCase();
    const combined = description + ' ' + title;

    // If task has detailed acceptance criteria, slice by those
    if (task.acceptanceCriteria && task.acceptanceCriteria.length > 3) {
      return 'acceptance_criteria';
    }

    // If task involves multiple components
    if (factors.some(f => f.includes('UI') || f.includes('API') || f.includes('Database'))) {
      return 'component_separation';
    }

    // If task involves different layers (frontend, backend, database)
    if (combined.match(/frontend|backend|database|api|ui/) && 
        factors.some(f => f.includes('changes required'))) {
      return 'layer_separation';
    }

    // If task involves phases (setup, implementation, testing)
    if (combined.match(/implement|test|deploy|setup|configure/)) {
      return 'feature_phases';
    }

    // If task has high risk factors
    if (factors.some(f => f.includes('breaking') || f.includes('external'))) {
      return 'risk_mitigation';
    }

    return 'generic';
  }

  sliceByAcceptanceCriteria(task, complexityAnalysis) {
    const slices = [];
    const criteriaPerSlice = Math.ceil(task.acceptanceCriteria.length / 3);

    for (let i = 0; i < task.acceptanceCriteria.length; i += criteriaPerSlice) {
      const sliceCriteria = task.acceptanceCriteria.slice(i, i + criteriaPerSlice);
      const sliceTitle = `${task.title} - Part ${Math.floor(i / criteriaPerSlice) + 1}`;
      
      const slice = this.createTaskSlice(task, sliceTitle, sliceCriteria, {
        focus: this.generateSliceFocus(sliceCriteria),
        dependencies: i > 0 ? [`${task.title} - Part ${Math.floor(i / criteriaPerSlice)}`] : [],
        order: Math.floor(i / criteriaPerSlice) + 1
      });
      
      slices.push(slice);
    }

    return slices;
  }

  sliceByComponents(task, complexityAnalysis) {
    const slices = [];
    const components = this.identifyComponents(task, complexityAnalysis);

    components.forEach((component, index) => {
      const sliceTitle = `${task.title} - ${component.name}`;
      const slice = this.createTaskSlice(task, sliceTitle, component.criteria, {
        focus: component.description,
        dependencies: component.dependencies || [],
        order: index + 1,
        component: component.name
      });
      
      slices.push(slice);
    });

    return slices.length > 1 ? slices : [task];
  }

  sliceByLayers(task, complexityAnalysis) {
    const layers = [
      {
        name: 'Database Layer',
        keywords: ['database', 'schema', 'migration', 'model', 'data'],
        order: 1
      },
      {
        name: 'API Layer', 
        keywords: ['api', 'endpoint', 'service', 'backend', 'logic'],
        order: 2
      },
      {
        name: 'UI Layer',
        keywords: ['ui', 'interface', 'frontend', 'component', 'page'],
        order: 3
      },
      {
        name: 'Testing Layer',
        keywords: ['test', 'testing', 'validation', 'verify'],
        order: 4
      }
    ];

    const slices = [];
    const description = (task.description || '').toLowerCase();
    const combinedText = description + ' ' + (task.title || '').toLowerCase();

    layers.forEach(layer => {
      if (layer.keywords.some(keyword => combinedText.includes(keyword))) {
        const relevantCriteria = task.acceptanceCriteria?.filter(criteria => 
          layer.keywords.some(keyword => criteria.toLowerCase().includes(keyword))
        ) || [];

        if (relevantCriteria.length > 0 || layer.keywords.some(keyword => combinedText.includes(keyword))) {
          const sliceTitle = `${task.title} - ${layer.name}`;
          const slice = this.createTaskSlice(task, sliceTitle, relevantCriteria, {
            focus: `Implement ${layer.name.toLowerCase()} components`,
            dependencies: layer.order > 1 ? [`${task.title} - ${layers[layer.order - 2].name}`] : [],
            order: layer.order,
            layer: layer.name
          });
          
          slices.push(slice);
        }
      }
    });

    return slices.length > 1 ? slices : [task];
  }

  sliceByPhases(task, complexityAnalysis) {
    const phases = [
      {
        name: 'Setup & Configuration',
        keywords: ['setup', 'configure', 'install', 'initialize', 'create'],
        order: 1
      },
      {
        name: 'Core Implementation',
        keywords: ['implement', 'develop', 'build', 'create', 'add'],
        order: 2
      },
      {
        name: 'Testing & Validation',
        keywords: ['test', 'validate', 'verify', 'check'],
        order: 3
      },
      {
        name: 'Documentation & Deployment',
        keywords: ['document', 'deploy', 'release', 'publish'],
        order: 4
      }
    ];

    const slices = [];
    const description = (task.description || '').toLowerCase();
    const combinedText = description + ' ' + (task.title || '').toLowerCase();

    // Always include setup and core implementation
    const corePhases = phases.slice(0, 2);
    const optionalPhases = phases.slice(2);

    // Add core phases
    corePhases.forEach(phase => {
      const sliceTitle = `${task.title} - ${phase.name}`;
      const slice = this.createTaskSlice(task, sliceTitle, [], {
        focus: phase.name.toLowerCase(),
        dependencies: phase.order > 1 ? [`${task.title} - ${phases[phase.order - 2].name}`] : [],
        order: phase.order,
        phase: phase.name
      });
      
      slices.push(slice);
    });

    // Add optional phases if mentioned in task
    optionalPhases.forEach(phase => {
      if (phase.keywords.some(keyword => combinedText.includes(keyword))) {
        const sliceTitle = `${task.title} - ${phase.name}`;
        const slice = this.createTaskSlice(task, sliceTitle, [], {
          focus: phase.name.toLowerCase(),
          dependencies: [`${task.title} - Core Implementation`],
          order: phase.order,
          phase: phase.name
        });
        
        slices.push(slice);
      }
    });

    return slices;
  }

  sliceByRiskLevel(task, complexityAnalysis) {
    const slices = [];
    const { factors } = complexityAnalysis;
    
    // Low risk slice - safe changes first
    const lowRiskCriteria = task.acceptanceCriteria?.filter(criteria => 
      !this.isHighRisk(criteria)
    ) || [];
    
    // High risk slice - breaking changes, external dependencies
    const highRiskCriteria = task.acceptanceCriteria?.filter(criteria => 
      this.isHighRisk(criteria)
    ) || [];

    if (lowRiskCriteria.length > 0) {
      const lowRiskSlice = this.createTaskSlice(task, `${task.title} - Safe Changes`, lowRiskCriteria, {
        focus: 'Implement low-risk changes first',
        dependencies: [],
        order: 1,
        risk: 'low'
      });
      slices.push(lowRiskSlice);
    }

    if (highRiskCriteria.length > 0) {
      const highRiskSlice = this.createTaskSlice(task, `${task.title} - High-Risk Changes`, highRiskCriteria, {
        focus: 'Implement high-risk changes with extra care',
        dependencies: lowRiskCriteria.length > 0 ? [`${task.title} - Safe Changes`] : [],
        order: 2,
        risk: 'high'
      });
      slices.push(highRiskSlice);
    }

    return slices.length > 1 ? slices : [task];
  }

  sliceGeneric(task, complexityAnalysis) {
    const description = task.description || '';
    const sentences = description.split(/[.!?]+/).filter(s => s.trim().length > 10);
    
    if (sentences.length < 3) {
      return [task];
    }

    const slices = [];
    const sentencesPerSlice = Math.ceil(sentences.length / 3);

    for (let i = 0; i < sentences.length; i += sentencesPerSlice) {
      const sliceSentences = sentences.slice(i, i + sentencesPerSlice);
      const sliceDescription = sliceSentences.join('. ').trim() + '.';
      const sliceTitle = `${task.title} - Part ${Math.floor(i / sentencesPerSlice) + 1}`;
      
      const slice = this.createTaskSlice(task, sliceTitle, [], {
        focus: sliceDescription,
        dependencies: i > 0 ? [`${task.title} - Part ${Math.floor(i / sentencesPerSlice)}`] : [],
        order: Math.floor(i / sentencesPerSlice) + 1
      });
      
      slice.description = sliceDescription;
      slices.push(slice);
    }

    return slices;
  }

  createTaskSlice(originalTask, title, acceptanceCriteria, sliceInfo) {
    return {
      id: uuidv4(),
      parentTaskId: originalTask.id,
      filePath: this.generateSliceFilePath(originalTask, sliceInfo.order),
      taskType: originalTask.taskType,
      title,
      description: sliceInfo.focus,
      priority: originalTask.priority,
      tags: [...(originalTask.tags || []), 'sliced-task'],
      acceptanceCriteria: acceptanceCriteria,
      estimatedComplexity: this.estimateSliceComplexity(acceptanceCriteria, sliceInfo),
      dependencies: sliceInfo.dependencies || [],
      createdAt: new Date().toISOString(),
      status: 'sliced',
      sliceInfo: {
        order: sliceInfo.order,
        totalSlices: 0, // Will be updated after all slices are created
        component: sliceInfo.component,
        layer: sliceInfo.layer,
        phase: sliceInfo.phase,
        risk: sliceInfo.risk
      }
    };
  }

  generateSliceFilePath(originalTask, order) {
    const originalPath = originalTask.filePath;
    const dir = path.dirname(originalPath);
    const ext = path.extname(originalPath);
    const basename = path.basename(originalPath, ext);
    
    return path.join(dir, `${basename}-part-${order}${ext}`);
  }

  estimateSliceComplexity(acceptanceCriteria, sliceInfo) {
    const criteriaCount = acceptanceCriteria.length || 1;
    
    let baseComplexity = 'low';
    if (criteriaCount > 3) baseComplexity = 'medium';
    if (criteriaCount > 6) baseComplexity = 'high';
    
    // Adjust based on slice info
    if (sliceInfo.risk === 'high') {
      baseComplexity = baseComplexity === 'low' ? 'medium' : 'high';
    }
    
    if (sliceInfo.layer === 'Database Layer') {
      baseComplexity = baseComplexity === 'low' ? 'medium' : baseComplexity;
    }
    
    return baseComplexity;
  }

  identifyComponents(task, complexityAnalysis) {
    const components = [];
    const description = (task.description || '').toLowerCase();
    const { factors } = complexityAnalysis;
    
    // Common component patterns
    const componentTypes = [
      {
        name: 'Database Component',
        keywords: ['database', 'schema', 'migration', 'model'],
        description: 'Handle database-related changes'
      },
      {
        name: 'API Component',
        keywords: ['api', 'endpoint', 'service', 'route'],
        description: 'Implement API endpoints and services'  
      },
      {
        name: 'UI Component',
        keywords: ['ui', 'interface', 'component', 'page', 'form'],
        description: 'Create user interface elements'
      },
      {
        name: 'Authentication Component',
        keywords: ['auth', 'login', 'permission', 'security'],
        description: 'Handle authentication and authorization'
      },
      {
        name: 'Validation Component',
        keywords: ['validation', 'validate', 'check', 'verify'],
        description: 'Implement data validation and checks'
      }
    ];

    componentTypes.forEach(type => {
      if (type.keywords.some(keyword => description.includes(keyword))) {
        const relevantCriteria = task.acceptanceCriteria?.filter(criteria => 
          type.keywords.some(keyword => criteria.toLowerCase().includes(keyword))
        ) || [];

        components.push({
          name: type.name,
          description: type.description,
          criteria: relevantCriteria,
          dependencies: type.name === 'UI Component' ? ['API Component', 'Database Component'] : 
                       type.name === 'API Component' ? ['Database Component'] : []
        });
      }
    });

    return components;
  }

  generateSliceFocus(acceptanceCriteria) {
    if (!acceptanceCriteria || acceptanceCriteria.length === 0) {
      return 'Complete assigned implementation tasks';
    }
    
    const firstCriteria = acceptanceCriteria[0].toLowerCase();
    
    if (firstCriteria.includes('user')) return 'Focus on user-facing functionality';
    if (firstCriteria.includes('api')) return 'Implement API endpoints and services';
    if (firstCriteria.includes('database')) return 'Handle database schema and operations';
    if (firstCriteria.includes('test')) return 'Ensure comprehensive testing coverage';
    if (firstCriteria.includes('security')) return 'Implement security measures';
    
    return 'Complete the specified requirements';
  }

  isHighRisk(criteria) {
    const riskKeywords = [
      'breaking', 'remove', 'delete', 'replace', 'external', 
      'third-party', 'security', 'production', 'migration'
    ];
    
    return riskKeywords.some(keyword => 
      criteria.toLowerCase().includes(keyword)
    );
  }

  async writeSlicesToFiles(slices, originalTask) {
    const writtenSlices = [];
    
    for (const slice of slices) {
      // Update total slices count
      slice.sliceInfo.totalSlices = slices.length;
      
      // Generate file content
      const content = this.generateSliceFileContent(slice, originalTask);
      
      try {
        // Ensure directory exists
        await fs.ensureDir(path.dirname(slice.filePath));
        
        // Write slice file
        await fs.writeFile(slice.filePath, content);
        console.log(`Created slice file: ${slice.filePath}`);
        
        writtenSlices.push(slice);
      } catch (error) {
        console.error(`Error writing slice file ${slice.filePath}:`, error.message);
      }
    }
    
    return writtenSlices;
  }

  generateSliceFileContent(slice, originalTask) {
    const dependencies = slice.dependencies.map(dep => `"${dep}"`).join(', ');
    
    return `---
title: ${slice.title}
priority: ${slice.priority}
tags: ${JSON.stringify(slice.tags)}
complexity: ${slice.estimatedComplexity}
dependencies: [${dependencies}]
parent_task: ${originalTask.id}
slice_info:
  order: ${slice.sliceInfo.order}
  total_slices: ${slice.sliceInfo.totalSlices}
  ${slice.sliceInfo.component ? `component: ${slice.sliceInfo.component}` : ''}
  ${slice.sliceInfo.layer ? `layer: ${slice.sliceInfo.layer}` : ''}
  ${slice.sliceInfo.phase ? `phase: ${slice.sliceInfo.phase}` : ''}
  ${slice.sliceInfo.risk ? `risk: ${slice.sliceInfo.risk}` : ''}
---

# ${slice.title}

${slice.description}

## Parent Task
This is part ${slice.sliceInfo.order} of ${slice.sliceInfo.totalSlices} from the original task: **${originalTask.title}**

## Acceptance Criteria
${slice.acceptanceCriteria.map((criteria, i) => `${i + 1}. ${criteria}`).join('\n')}

${slice.dependencies.length > 0 ? `## Dependencies
This slice depends on completing:
${slice.dependencies.map(dep => `- ${dep}`).join('\n')}` : ''}

## Implementation Notes
- Focus: ${slice.sliceInfo.focus || slice.description}
- Estimated Complexity: ${slice.estimatedComplexity}
- Type: ${slice.taskType}

---
*Generated by Task Slicer - ${new Date().toISOString()}*
`;
  }
}

module.exports = TaskSlicer;